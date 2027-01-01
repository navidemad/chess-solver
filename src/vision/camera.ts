import type { Photo } from "./boardReader";

export const openCamera = async (): Promise<MediaStream> => {
  // Browsers hide the camera from pages not served over HTTPS
  if (navigator.mediaDevices === undefined) throw new Error("La caméra exige une adresse en HTTPS.");
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 960 } }
    });
  } catch (error) {
    const name = error instanceof DOMException ? error.name : "";
    if (name === "NotAllowedError") throw new Error("Accès à la caméra refusé. Autorise-le dans les réglages du navigateur.");
    if (name === "NotFoundError") throw new Error("Aucune caméra trouvée sur cet appareil.");
    throw new Error("La caméra ne répond pas. Ferme les autres apps qui l'utilisent.");
  }
};

/** Large enough to read a board, small enough for a phone's memory. */
const MAX_SIDE = 1600;

const toPhoto = (image: CanvasImageSource, width: number, height: number): Photo => {
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
  return Object.assign(canvas, { videoWidth: canvas.width, videoHeight: canvas.height });
};

export const photoFromFile = async (file: Blob): Promise<Photo> => {
  const image = await createImageBitmap(file).catch(() => {
    throw new Error("Ce fichier n'est pas une image lisible.");
  });
  const photo = toPhoto(image, image.width, image.height);
  image.close();
  return photo;
};

export const photoFromVideo = (video: HTMLVideoElement): Photo => toPhoto(video, video.videoWidth, video.videoHeight);
