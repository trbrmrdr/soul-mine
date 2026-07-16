declare module "*.glsl" {
    const content: any;
    export default content;
  }

declare module "*.frag" {
    const content: any;
    export default content;
  }

declare module "*.vert" {
    const content: any;
    export default content;
  }

interface WebpackRequireContext {
    (path: string): unknown;
    keys(): string[];
    resolve(path: string): string;
    id: string;
}

interface NodeRequire {
    context(
        directory: string,
        useSubdirectories?: boolean,
        regExp?: RegExp,
    ): WebpackRequireContext;
}
  
