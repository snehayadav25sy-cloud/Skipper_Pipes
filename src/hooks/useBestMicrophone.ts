import { useState, useEffect, useCallback } from "react";

export type MicType = "bluetooth" | "external" | "default";

interface MicInfo {
  deviceId: string;
  label: string;
  type: MicType;
}

function classifyMic(device: MediaDeviceInfo): MicType {
  const label = device.label.toLowerCase();
  const btKeywords = ["bluetooth", "airpods", "galaxy buds", "jabra", "bose", "sony wh", "sony wf", "beats", "jbl", "sennheiser momentum"];
  if (btKeywords.some((kw) => label.includes(kw))) return "bluetooth";
  
  const defaultKeywords = ["built-in", "internal", "default", "integrated", "laptop", "realtek", "hd audio"];
  if (defaultKeywords.some((kw) => label.includes(kw))) return "default";
  
  // If it's not bluetooth and not a known built-in, treat as external
  if (device.deviceId !== "default" && device.deviceId !== "communications") {
    return "external";
  }
  return "default";
}

function pickBest(mics: MicInfo[]): MicInfo | null {
  if (mics.length === 0) return null;
  const priority: MicType[] = ["bluetooth", "external", "default"];
  for (const p of priority) {
    const found = mics.find((m) => m.type === p);
    if (found) return found;
  }
  return mics[0];
}

export function useBestMicrophone() {
  const [bestMic, setBestMic] = useState<MicInfo | null>(null);
  const [allMics, setAllMics] = useState<MicInfo[]>([]);

  const detectMics = useCallback(async () => {
    try {
      // Need permission first to get labels
      const tempStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      tempStream.getTracks().forEach((t) => t.stop());

      const devices = await navigator.mediaDevices.enumerateDevices();
      const audioInputs = devices.filter(
        (d) => d.kind === "audioinput" && d.deviceId !== "default" && d.deviceId !== "communications"
      );

      const classified: MicInfo[] = audioInputs.map((d) => ({
        deviceId: d.deviceId,
        label: d.label || "Unknown Microphone",
        type: classifyMic(d),
      }));

      setAllMics(classified);
      setBestMic(pickBest(classified));
    } catch {
      setBestMic(null);
    }
  }, []);

  useEffect(() => {
    detectMics();
    navigator.mediaDevices?.addEventListener("devicechange", detectMics);
    return () => {
      navigator.mediaDevices?.removeEventListener("devicechange", detectMics);
    };
  }, [detectMics]);

  const getMicLabel = (): string => {
    if (!bestMic) return "Using default microphone";
    switch (bestMic.type) {
      case "bluetooth": return `Using Bluetooth mic: ${bestMic.label}`;
      case "external": return `Using external mic: ${bestMic.label}`;
      default: return `Using default device mic`;
    }
  };

  return { bestMic, allMics, getMicLabel, refresh: detectMics };
}
