export function buildUserName({
  firstName,
  lastName,
  mode = 'long',
}: {
  firstName?: string;
  lastName?: string;
  mode?: 'long' | 'short' | 'abbr';
}): string {
  const fnParts =
    firstName
      ?.split(' ')
      .map(p => p.trim())
      .filter(p => p.length > 0) ?? [];

  const lnParts =
    lastName
      ?.split(' ')
      .map(p => p.trim())
      .filter(p => p.length > 0) ?? [];

  const hasFN = fnParts.length > 0;
  const hasLN = lnParts.length > 0;

  if (!hasFN && !hasLN) {
    return '';
  }

  if (mode === 'long') {
    if (hasFN && hasLN) {
      return `${fnParts.join(' ')} ${lnParts.join(' ')}`;
    }
    return hasFN ? fnParts.join(' ') : lnParts.join(' ');
  }

  if (mode === 'short') {
    if (hasFN && hasLN) {
      return `${fnParts[0]} ${lnParts[0]}`;
    }
    return hasFN ? fnParts[0] : lnParts[0];
  }

  if (mode === 'abbr') {
    if (hasFN && hasLN) {
      return `${fnParts[0][0]}${lnParts[0][0]}`.toUpperCase();
    }
    return hasFN ? fnParts[0][0].toUpperCase() : lnParts[0][0].toUpperCase();
  }

  return '';
}
