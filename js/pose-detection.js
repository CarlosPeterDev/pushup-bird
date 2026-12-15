// MediaPipe Pose Landmarker, lite model, running entirely on this device.
const asset = (p) => new URL(`../assets/${p}`, import.meta.url).href;

export class PoseDetector {
  constructor() {
    this.landmarker = null;
    this.delegate = '';
    this.lastTime = 0;
  }

  async init(forceCpu = false) {
    if (this.landmarker) return;
    const { FilesetResolver, PoseLandmarker } = await import(asset('vendor/vision_bundle.mjs'));
    const files = await FilesetResolver.forVisionTasks(asset('vendor/wasm'));
    let lastError;
    for (const delegate of forceCpu ? ['CPU'] : ['GPU', 'CPU']) {
      try {
        this.landmarker = await PoseLandmarker.createFromOptions(files, {
          baseOptions: { modelAssetPath: asset('models/pose_landmarker_lite.task'), delegate },
          runningMode: 'VIDEO',
          numPoses: 1,
          minPoseDetectionConfidence: 0.6,
          minPosePresenceConfidence: 0.6,
          minTrackingConfidence: 0.6,
        });
        this.delegate = delegate;
        return;
      } catch (e) { lastError = e; }
    }
    throw new Error(`Pose detection could not start in this browser. ${lastError?.message || ''}`);
  }

  detect(video, now) {
    if (!this.landmarker || video.readyState < 2) return null;
    this.lastTime = Math.max(this.lastTime + 1, Math.floor(now));
    try {
      const r = this.landmarker.detectForVideo(video, this.lastTime);
      return { landmarks: r.landmarks[0] || null, world: r.worldLandmarks[0] || null };
    } catch (e) {
      // Some GPUs fail only at run time: rebuild on the CPU.
      console.warn('pose inference failed', e);
      if (this.delegate === 'GPU') { this.landmarker = null; this.init(true).catch(console.error); }
      return null;
    }
  }
}
