// Optional browser data saver and the read-only Apps Script bridge used by index.html.
interface Navigator {
  readonly connection?: { readonly saveData?: boolean }
}
interface CatalogRequest {
  withFailureHandler(handler: (error: Error) => void): CatalogRequest
  withSuccessHandler(handler: (result: {games: unknown[], updated: string}) => void): CatalogRequest
  getData(): void
}
declare const google: { script: { run: CatalogRequest } }
