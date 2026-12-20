declare module '*.glb' {
  const data: Uint8Array<ArrayBuffer> | string
  export default data
}
declare module '*.jpg' {
  const url: string
  export default url
}
declare module '*.png' {
  const url: string
  export default url
}
declare module '*.wav' {
  const data: Uint8Array | string
  export default data
}
declare const TEST_BUILD: boolean
