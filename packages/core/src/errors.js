export class ParseError extends Error {
  constructor(path, message) {
    super(`${path}: ${message}`);
    this.name = "ParseError";
    this.path = path;
  }
}
