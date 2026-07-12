/**
 * MOCK MODE: ProtectedRoute is bypassed — all routes accessible without login.
 * This allows full frontend testing without a real backend.
 */
export default function ProtectedRoute({ children }) {
  return children;
}
