export type VoiceStatus = 'idle' | 'listening' | 'unsupported' | 'denied' | 'error';

export interface VoiceProvider {
  readonly id: string;
  isSupported(): boolean;
  start(
    onTranscript: (text: string, isFinal: boolean) => void,
    onStatus: (status: VoiceStatus, message?: string) => void
  ): void;
  stop(): void;
}

/**
 * Minimal strict Web Speech API type declarations so TypeScript compiles cleanly
 * without relying on non-standard global DOM SpeechRecognition typings.
 */
interface SpeechRecognitionAlternativeLike {
  readonly transcript: string;
  readonly confidence: number;
}

interface SpeechRecognitionResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionResultListLike {
  readonly length: number;
  [index: number]: SpeechRecognitionResultLike;
}

interface SpeechRecognitionEventLike extends Event {
  readonly resultIndex: number;
  readonly results: SpeechRecognitionResultListLike;
}

interface SpeechRecognitionErrorEventLike extends Event {
  readonly error: string;
  readonly message?: string;
}

interface SpeechRecognitionInstance extends EventTarget {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onstart: ((this: SpeechRecognitionInstance, ev: Event) => void) | null;
  onresult: ((this: SpeechRecognitionInstance, ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((this: SpeechRecognitionInstance, ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: ((this: SpeechRecognitionInstance, ev: Event) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

type SpeechWindow = Window & {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
};

function getSpeechRecognitionCtor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const speechWin = window as unknown as SpeechWindow;
  return speechWin.SpeechRecognition ?? speechWin.webkitSpeechRecognition ?? null;
}

/**
 * v1 VoiceProvider backed by native Web Speech API (`es-ES`).
 * Gracefully degrades to keyboard input when WebView2/OS blocks microphone access
 * or lacks speech recognition services.
 */
export class WebSpeechProvider implements VoiceProvider {
  public readonly id = 'web-speech-es';

  private recognition: SpeechRecognitionInstance | null = null;
  private manualStop = false;
  private terminalStatusEmitted = false;

  public isSupported(): boolean {
    return getSpeechRecognitionCtor() !== null;
  }

  public start(
    onTranscript: (text: string, isFinal: boolean) => void,
    onStatus: (status: VoiceStatus, message?: string) => void
  ): void {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      onStatus(
        'unsupported',
        'Dictado por voz no disponible en este entorno. Escribe tu comando.'
      );
      return;
    }

    this.cleanupInstance();
    this.manualStop = false;
    this.terminalStatusEmitted = false;

    try {
      const recognition = new Ctor();
      recognition.lang = 'es-ES';
      recognition.interimResults = true;
      recognition.continuous = false;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        onStatus('listening', 'Escuchando en español...');
      };

      recognition.onresult = (event: SpeechRecognitionEventLike) => {
        let combined = '';
        let hasFinal = false;

        for (let i = 0; i < event.results.length; i += 1) {
          const result = event.results[i];
          if (result && result.length > 0 && result[0]) {
            combined += result[0].transcript;
            if (result.isFinal) {
              hasFinal = true;
            }
          }
        }

        const normalized = combined.trim();
        if (normalized.length > 0) {
          onTranscript(normalized, hasFinal);
        }
      };

      recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
        if (this.manualStop && event.error === 'aborted') {
          this.terminalStatusEmitted = true;
          onStatus('idle');
          return;
        }

        this.terminalStatusEmitted = true;

        switch (event.error) {
          case 'not-allowed':
          case 'service-not-allowed':
            onStatus(
              'denied',
              'Permiso de micrófono denegado. Continúa escribiendo con el teclado.'
            );
            break;
          case 'network':
            onStatus(
              'error',
              'Servicio de voz sin red en WebView. Usa entrada por teclado (offline).'
            );
            break;
          case 'audio-capture':
            onStatus('error', 'No se detectó micrófono activo. Escribe tu comando.');
            break;
          case 'no-speech':
            onStatus('idle', 'No se detectó voz. Pulsa el micrófono o escribe.');
            break;
          case 'aborted':
            onStatus('idle');
            break;
          default:
            onStatus('error', 'Dictado interrumpido. Puedes escribir tu comando.');
            break;
        }
      };

      recognition.onend = () => {
        this.recognition = null;
        if (!this.terminalStatusEmitted) {
          onStatus('idle');
        }
      };

      this.recognition = recognition;
      recognition.start();
    } catch {
      this.recognition = null;
      onStatus(
        'unsupported',
        'No se pudo iniciar el micrófono. Escribe tu comando directamente.'
      );
    }
  }

  public stop(): void {
    this.manualStop = true;
    if (!this.recognition) {
      return;
    }

    try {
      this.recognition.stop();
    } catch {
      this.cleanupInstance();
    }
  }

  private cleanupInstance(): void {
    if (!this.recognition) {
      return;
    }
    try {
      this.recognition.onstart = null;
      this.recognition.onresult = null;
      this.recognition.onerror = null;
      this.recognition.onend = null;
      this.recognition.abort();
    } catch {
      // Ignore abort errors on stale instances
    } finally {
      this.recognition = null;
    }
  }
}

export type VoiceProviderFactory = () => VoiceProvider;

let customVoiceProviderFactory: VoiceProviderFactory | null = null;

/**
 * v2 Extension Hook (Whisper Local Adapter Stub):
 * Register a custom offline provider (e.g. `WhisperLocalProvider` backed by
 * `whisper.cpp` / Tauri Rust command stream) without modifying UI components.
 *
 * Example v2 integration:
 * ```ts
 * registerCustomVoiceProvider(() => new WhisperLocalProvider({ model: 'ggml-small-q5_1' }));
 * ```
 */
export function registerCustomVoiceProvider(factory: VoiceProviderFactory | null): void {
  customVoiceProviderFactory = factory;
}

export function createVoiceProvider(): VoiceProvider {
  if (customVoiceProviderFactory) {
    return customVoiceProviderFactory();
  }
  return new WebSpeechProvider();
}
