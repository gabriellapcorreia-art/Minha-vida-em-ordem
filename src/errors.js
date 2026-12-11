export class UserError extends Error {}

export function sessionRejected(error) {
  return error?.name === 'AuthSessionMissingError' ||
    [401, 403].includes(error?.status) ||
    ['bad_jwt', 'session_not_found', 'user_not_found'].includes(error?.code);
}
