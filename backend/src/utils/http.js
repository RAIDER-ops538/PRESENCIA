function asyncHandler(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function validId(value) {
  return /^\d+$/.test(String(value)) && Number(value) > 0;
}

module.exports = { asyncHandler, httpError, validId };
