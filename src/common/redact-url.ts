// query parameters that may carry a secret: a client that sends the ingestion
// token in the query by mistake (it only goes in the Authorization header)
// must not leave it in the logs
const SECRET_PARAMS = /([?&]token=)[^&#]*/gi;

/** The URL with the secret query parameters hidden, for logs and errors */
export const redactUrl = (url: string) => url.replace(SECRET_PARAMS, '$1***');
