"use client";

import { useCallback, useRef, useState } from "react";
import { synthesizeVietnameseTts, type BorrowerAuthOptions } from "@/lib/api-client";
import { useVayShieldStore } from "@/stores/useVayShieldStore";

/**
 * Đọc cảnh báo bằng giọng tiếng Việt:
 * - Tôn trọng cài đặt trình đọc màn hình TalkBack/VoiceOver (EC-UX16: tránh đọc chồng giọng).
 * - Thử giọng Server Edge Neural (`POST /api/v1/tts/synthesize-vi`, audio/mpeg base64),
 *   tự hạ cấp mượt sang Web Speech API (`vi-VN`) nếu offline hoặc trình duyệt chặn autoplay (EC-UX15).
 */
export function useVietnameseVoice(auth?: BorrowerAuthOptions) {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [blockedAutoplay, setBlockedAutoplay] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const reduceForScreenReader = useVayShieldStore((s) => s.reduceVoiceForScreenReader);

  const stop = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  }, []);

  const speakBrowserFallback = useCallback((text: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setIsSpeaking(false);
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = "vi-VN";
      utterance.rate = 0.92;
      const voices = window.speechSynthesis.getVoices();
      const viVoice = voices.find((v) => v.lang.toLowerCase().startsWith("vi"));
      if (viVoice) utterance.voice = viVoice;
      utterance.onstart = () => {
        setIsSpeaking(true);
        setBlockedAutoplay(false);
      };
      utterance.onend = () => setIsSpeaking(false);
      utterance.onerror = () => setIsSpeaking(false);
      window.speechSynthesis.speak(utterance);
    } catch {
      setIsSpeaking(false);
    }
  }, []);

  const speak = useCallback(
    async (textVi: string, options?: { force?: boolean }) => {
      const clean = textVi.trim();
      if (!clean) return;
      if (reduceForScreenReader && !options?.force) return;

      stop();
      setIsSpeaking(true);

      try {
        const res = await synthesizeVietnameseTts(
          {
            text_vi: clean.slice(0, 980),
            voice: "VI_FEMALE_SOUTH",
            speaking_rate: 0.92,
          },
          auth
        );
        if (res.engine === "SERVER_TTS" && res.audio_base64 && res.audio_mime) {
          const audio = new Audio(`data:${res.audio_mime};base64,${res.audio_base64}`);
          audioRef.current = audio;
          audio.onended = () => setIsSpeaking(false);
          audio.onerror = () => speakBrowserFallback(res.normalized_text_vi || clean);
          try {
            await audio.play();
            setBlockedAutoplay(false);
            return;
          } catch {
            // Trình duyệt chặn autoplay trước khi có cử chỉ người dùng (EC-UX15)
            setBlockedAutoplay(true);
            setIsSpeaking(false);
            return;
          }
        }
        speakBrowserFallback(res.normalized_text_vi || clean);
      } catch {
        speakBrowserFallback(clean);
      }
    },
    [auth, reduceForScreenReader, speakBrowserFallback, stop]
  );

  return {
    speak,
    stop,
    isSpeaking,
    blockedAutoplay,
  };
}
