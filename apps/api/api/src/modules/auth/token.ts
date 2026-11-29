import jwt from 'jsonwebtoken';

interface TokenUser {
  azureOid: string;
  email: string;
  displayName: string;
}

// The app's own access token, used by dev-login and SSO alike, so the rest of
// the API (middleware/auth.ts) doesn't care how the user signed in.
// sub = azureOid, email, name
export function signAccessToken(user: TokenUser): string {
  return jwt.sign(
    { sub: user.azureOid, email: user.email, name: user.displayName },
    process.env.NEXTAUTH_SECRET!,
    { expiresIn: '8h' },
  );
}
