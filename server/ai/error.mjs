export class AiError extends Error {
  constructor(code, message, usage = null) {
    super(message);
    this.name = 'AiError';
    this.code = code;
    this.usage = usage;
  }
}
