/**
 * Standardized JSON API response envelope.
 */
export class ApiResponse {
  /**
   * @param {number} statusCode - HTTP status code.
   * @param {string} message - Short response summary.
   * @param {unknown} [data=null] - Response payload.
   */
  constructor(statusCode, message, data = null) {
    this.success = statusCode < 400;
    this.statusCode = statusCode;
    this.message = message;
    this.data = data;
    this.timestamp = new Date().toISOString();
  }
}

/**
 * Sends a standardized JSON response with the given HTTP status code.
 *
 * @param {import('express').Response} res
 * @param {number} statusCode
 * @param {string} message
 * @param {unknown} [data=null]
 */
export const sendResponse = (res, statusCode, message, data = null) =>
  res.status(statusCode).json(new ApiResponse(statusCode, message, data));
