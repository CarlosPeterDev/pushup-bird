export class Camera {
  constructor(video) {
    this.video = video;
    this.stream = null;
    this.onEnded = null;
  }

  async start() {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('This browser cannot open the camera. Use a current Chrome, Edge, Firefox or Safari over HTTPS.');
    }
    this.stop();
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30, max: 30 } },
      });
    } catch (e) {
      const why = {
        NotAllowedError: 'Camera permission was denied. Allow the camera for this site in your browser settings, then try again.',
        NotFoundError: 'No camera was found on this device.',
        NotReadableError: 'The camera is being used by another app. Close it and try again.',
      }[e.name];
      throw new Error(why || `The camera could not start (${e.name}).`);
    }
    this.stream.getVideoTracks()[0].addEventListener('ended', () => this.onEnded?.());
    this.video.srcObject = this.stream;
    await this.video.play();
  }

  get live() { return this.stream?.getVideoTracks()[0]?.readyState === 'live'; }
  get aspect() { return this.video.videoWidth && this.video.videoHeight ? this.video.videoWidth / this.video.videoHeight : 0.75; }

  stop() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.video.srcObject = null;
  }
}
