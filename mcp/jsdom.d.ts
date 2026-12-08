// jsdom no trae tipos y solo se usa para el DOMParser de Node (mcp/environment.ts).
declare module 'jsdom' {
  export class JSDOM {
    window: { DOMParser: typeof DOMParser };
  }
}
