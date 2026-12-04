import { describe, it, expect, beforeEach } from "vitest";

// jsdom has no Web Audio, so these tests pin the no-op path and the stored choice.
describe("sound engine", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("is on by default and every effect is a safe no-op without Web Audio", async () => {
    const sound = await import("./engine.js");
    expect(sound.soundState().enabled).toBe(true);
    expect(sound.soundState().running).toBe(false);
    expect(sound.soundLabel(sound.soundState())).toBe("Tap for sound");
    expect(() => {
      sound.armSound();
      sound.thunder();
      sound.beep(2);
      sound.tick();
      sound.rain(1, 0.4);
      sound.music(0, 0.4);
      sound.rain(0, 1.5);
      sound.music(1, 3);
    }).not.toThrow();
  });

  it("labels each state", async () => {
    const { soundLabel } = await import("./engine.js");
    expect(soundLabel({ enabled: true, running: true })).toBe("Sound on");
    expect(soundLabel({ enabled: false, running: false })).toBe("Sound off");
  });
});
