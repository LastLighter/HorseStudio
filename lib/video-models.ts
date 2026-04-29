export const VIDEO_MODES = ["image", "text", "reference", "edit"] as const;
export const VIDEO_RESOLUTIONS = ["720P", "1080P"] as const;
export const VIDEO_RATIOS = ["16:9", "9:16", "1:1", "4:3", "3:4"] as const;
export const VIDEO_AUDIO_SETTINGS = ["auto", "origin"] as const;

export type VideoMode = (typeof VIDEO_MODES)[number];
export type VideoResolution = (typeof VIDEO_RESOLUTIONS)[number];
export type VideoRatio = (typeof VIDEO_RATIOS)[number];
export type VideoAudioSetting = (typeof VIDEO_AUDIO_SETTINGS)[number];

export type VideoMediaType = "first_frame" | "reference_image" | "video";

export type VideoMedia = {
  type: VideoMediaType;
  url: string;
};

