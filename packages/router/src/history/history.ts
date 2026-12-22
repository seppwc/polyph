export interface RouterHistory {
  readonly location: string;
  push(path: string): void;
  replace(path: string): void;
  back(): void;
  listen(listener: (path: string) => void): () => void;
}
