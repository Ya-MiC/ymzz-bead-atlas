declare module 'imagetracerjs' {
  export interface TracerImageData {
    width: number
    height: number
    data: Uint8ClampedArray | Uint8Array
  }
  const ImageTracer: {
    imagedataToSVG(imgd: TracerImageData, options?: Record<string, unknown> | string): string
  }
  export default ImageTracer
}
