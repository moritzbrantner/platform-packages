import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import type { SpeechStreamingTranscriber } from "@moritzbrantner/speech";
import { SpeechTranscriberPanel, useSpeechTranscriber } from "@moritzbrantner/speech";

class MockTrack {
  stop = vi.fn();
}

class MockMediaStream {
  track = new MockTrack();

  getTracks() {
    return [this.track] as unknown as MediaStreamTrack[];
  }
}

class MockMediaRecorder {
  state: "inactive" | "paused" | "recording" = "inactive";
  mimeType = "audio/webm";
  private chunkCount = 0;
  private dataListeners = new Set<(event: Event & { data: Blob }) => void>();
  private stopListeners = new Set<() => void>();

  addEventListener(
    type: "dataavailable" | "stop",
    listener: ((event: Event & { data: Blob }) => void) | (() => void),
  ) {
    if (type === "dataavailable") {
      this.dataListeners.add(listener as (event: Event & { data: Blob }) => void);
      return;
    }

    this.stopListeners.add(listener as () => void);
  }

  removeEventListener(
    type: "dataavailable" | "stop",
    listener: ((event: Event & { data: Blob }) => void) | (() => void),
  ) {
    if (type === "dataavailable") {
      this.dataListeners.delete(listener as (event: Event & { data: Blob }) => void);
      return;
    }

    this.stopListeners.delete(listener as () => void);
  }

  requestData() {
    if (this.state !== "recording") {
      return;
    }

    const blob = new Blob([`chunk-${this.chunkCount}`], {
      type: this.mimeType,
    });
    this.chunkCount += 1;

    for (const listener of this.dataListeners) {
      listener({ data: blob } as Event & { data: Blob });
    }
  }

  start() {
    this.state = "recording";
  }

  stop() {
    this.state = "inactive";

    for (const listener of this.stopListeners) {
      listener();
    }
  }
}

describe("@moritzbrantner/speech component", () => {
  test("records audio chunks, transcribes them, and lets the transcript be edited", async () => {
    const mediaStream = new MockMediaStream();
    let recorder: MockMediaRecorder | undefined;
    const transcriber = {
      transcribe: vi.fn(async ({ chunkIndex }: { chunkIndex?: number }) => {
        if (chunkIndex === 0) {
          return {
            text: "hello there",
          };
        }

        return {
          text: "there from speech",
        };
      }),
    };

    render(
      <SpeechTranscriberPanel
        transcriber={transcriber}
        timesliceMs={1000}
        mediaDevices={{
          getUserMedia: vi.fn(async () => mediaStream as unknown as MediaStream),
        }}
        mediaRecorderFactory={() => {
          recorder = new MockMediaRecorder();
          return recorder;
        }}
      />,
    );

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Start recording" }));
    });

    await waitFor(() => {
      expect(screen.getByText("Recording")).toBeTruthy();
    });

    await act(async () => {
      recorder?.requestData();
    });

    await waitFor(() => {
      expect(screen.getByDisplayValue("hello there")).toBeTruthy();
    });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Stop recording" }));
    });

    await waitFor(() => {
      expect(screen.getByDisplayValue("hello there from speech")).toBeTruthy();
    });

    const textarea = screen.getByLabelText("Transcript");
    fireEvent.change(textarea, {
      target: {
        value: "hello there from speech and prediction",
      },
    });

    expect(screen.getByDisplayValue("hello there from speech and prediction")).toBeTruthy();
    expect(transcriber.transcribe).toHaveBeenCalledTimes(2);
    expect(mediaStream.track.stop).toHaveBeenCalledTimes(1);
  });

  test("accepts incremental results from a streaming transcriber session", async () => {
    const mediaStream = new MockMediaStream();
    let recorder: MockMediaRecorder | undefined;
    const streamingTranscriber = {
      openSession: vi.fn(async ({ onResult }) => ({
        async sendAudioChunk({ chunkIndex }: { chunkIndex?: number }) {
          if (chunkIndex === 0) {
            onResult({
              text: "hello from",
              isFinal: false,
              segments: [
                {
                  id: "live-0",
                  text: "hello from",
                  startTimeMs: 0,
                  endTimeMs: 700,
                  final: false,
                  source: "live-stream",
                },
              ],
            });
            return;
          }

          onResult({
            text: "hello from websocket",
            isFinal: true,
            segments: [
              {
                id: "live-0",
                text: "hello from websocket",
                startTimeMs: 0,
                endTimeMs: 1200,
                final: true,
                source: "live-stream",
              },
            ],
          });
        },
        async close() {},
      })),
    } satisfies SpeechStreamingTranscriber;

    render(
      <SpeechTranscriberPanel
        streamingTranscriber={streamingTranscriber}
        timesliceMs={1000}
        mediaDevices={{
          getUserMedia: vi.fn(async () => mediaStream as unknown as MediaStream),
        }}
        mediaRecorderFactory={() => {
          recorder = new MockMediaRecorder();
          return recorder;
        }}
      />,
    );

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Start recording" }));
    });

    await waitFor(() => {
      expect(streamingTranscriber.openSession).toHaveBeenCalledTimes(1);
    });

    await act(async () => {
      recorder?.requestData();
    });

    await waitFor(() => {
      expect(screen.getByDisplayValue("hello from")).toBeTruthy();
    });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Stop recording" }));
    });

    await waitFor(() => {
      expect(screen.getByDisplayValue("hello from websocket")).toBeTruthy();
    });
  });

  test("releases the microphone when it unmounts during the permission prompt", async () => {
    const mediaStream = new MockMediaStream();
    const mediaRecorderFactory = vi.fn(() => new MockMediaRecorder());
    let grant: ((stream: MediaStream) => void) | undefined;

    const { unmount } = render(
      <SpeechTranscriberPanel
        transcriber={{ transcribe: async () => ({ text: "" }) }}
        mediaDevices={{
          getUserMedia: () =>
            new Promise((resolve) => {
              grant = resolve;
            }),
        }}
        mediaRecorderFactory={mediaRecorderFactory}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Start recording" }));
    unmount();
    await act(async () => grant?.(mediaStream as unknown as MediaStream));

    expect(mediaStream.track.stop).toHaveBeenCalledTimes(1);
    expect(mediaRecorderFactory).not.toHaveBeenCalled();
  });

  test("releases the microphone when the recorder cannot be created", async () => {
    const mediaStream = new MockMediaStream();

    render(
      <SpeechTranscriberPanel
        transcriber={{ transcribe: async () => ({ text: "" }) }}
        mediaDevices={{ getUserMedia: async () => mediaStream as unknown as MediaStream }}
        mediaRecorderFactory={() => {
          throw new Error("Unsupported mime type.");
        }}
      />,
    );

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Start recording" }));
    });

    expect(mediaStream.track.stop).toHaveBeenCalledTimes(1);
  });

  test("requests the microphone once when recording is started twice", () => {
    const getUserMedia = vi.fn(() => new Promise<MediaStream>(() => {}));
    let startRecording: (() => Promise<void>) | undefined;

    function Recorder() {
      ({ startRecording } = useSpeechTranscriber({
        transcriber: { transcribe: async () => ({ text: "" }) },
        mediaDevices: { getUserMedia },
      }));
      return null;
    }

    render(<Recorder />);
    act(() => {
      void startRecording?.();
      void startRecording?.();
    });

    expect(getUserMedia).toHaveBeenCalledTimes(1);
  });
});
