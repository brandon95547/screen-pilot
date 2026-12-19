/** An error whose message is written for the person using the extension. */
export class UserError extends Error {
  constructor(status, message, options) {
    super(message, options);
    this.status = status;
  }
}
