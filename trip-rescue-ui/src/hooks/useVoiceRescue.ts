import { useCallback, useEffect, useRef, useState } from "react";

export type VoiceLang = "en-IN" | "hi-IN";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionResultListLike {
  length: number;
  [index: number]: SpeechRecognitionResultLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: SpeechRecognitionResultListLike;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

interface UseVoiceRescueOptions {
  onInterimTranscript: (text: string) => void;
  onFinalTranscript: (text: string) => void;
}

/**
 * Browser Web Speech API hook tuned for Indian English / Hinglish ("en-IN")
 * and Hindi ("hi-IN") voice queries without backend dependencies.
 */
export function useVoiceRescue({
  onInterimTranscript,
  onFinalTranscript,
}: UseVoiceRescueOptions) {
  const [supported] = useState<boolean>(() => Boolean(getSpeechRecognitionCtor()));
  const [listening, setListening] = useState(false);
  const [voiceLang, setVoiceLang] = useState<VoiceLang>("en-IN");
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const finalCallbackRef = useRef(onFinalTranscript);
  const interimCallbackRef = useRef(onInterimTranscript);
  const deliveredFinalRef = useRef(false);
  const lastTranscriptRef = useRef("");

  finalCallbackRef.current = onFinalTranscript;
  interimCallbackRef.current = onInterimTranscript;

  const stopListening = useCallback(() => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore already-stopped errors.
    }
  }, []);

  const startListening = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setVoiceError("Voice input requires Chrome or Edge with Web Speech support.");
      return;
    }

    if (listening) {
      stopListening();
      return;
    }

    setVoiceError(null);
    deliveredFinalRef.current = false;
    lastTranscriptRef.current = "";

    const recognition = new Ctor();
    recognition.lang = voiceLang;
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognitionRef.current = recognition;

    recognition.onstart = () => {
      setListening(true);
    };

    recognition.onresult = (event) => {
      let combined = "";
      let isFinal = false;
      for (let i = 0; i < event.results.length; i++) {
        const result = event.results[i];
        combined += result[0]?.transcript ?? "";
        if (result.isFinal) {
          isFinal = true;
        }
      }

      const cleaned = combined.trim();
      lastTranscriptRef.current = cleaned;
      if (!cleaned) return;

      interimCallbackRef.current(cleaned);

      if (isFinal && !deliveredFinalRef.current) {
        deliveredFinalRef.current = true;
        setListening(false);
        finalCallbackRef.current(cleaned);
      }
    };

    recognition.onerror = (event) => {
      setListening(false);
      if (event.error === "aborted") return;
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        setVoiceError("Microphone permission denied. Allow mic access in your browser.");
      } else if (event.error === "no-speech") {
        setVoiceError("No speech detected. Tap the mic and speak clearly near the mic.");
      } else if (event.error === "network") {
        setVoiceError("Speech recognition service unavailable offline. Type your query instead.");
      } else {
        setVoiceError(`Voice input error (${event.error}).`);
      }
    };

    recognition.onend = () => {
      setListening(false);
      recognitionRef.current = null;
      // If user clicked Stop manually after speaking interim words, keep the text in input.
    };

    try {
      recognition.start();
    } catch (err) {
      setListening(false);
      setVoiceError(err instanceof Error ? err.message : "Could not start microphone.");
    }
  }, [listening, stopListening, voiceLang]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.abort();
      } catch {
        // Ignore cleanup errors.
      }
    };
  }, []);

  return {
    supported,
    listening,
    voiceLang,
    setVoiceLang,
    voiceError,
    clearVoiceError: () => setVoiceError(null),
    startListening,
    stopListening,
  };
}
