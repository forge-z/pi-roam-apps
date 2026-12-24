// A website may have been removed, even without changing the Vault token,
// while the Vault was reading it. Resolve the same revision and origin again.
export async function fillCurrent(
  matching: () => Promise<string>,
  read: (
    token: string,
    deliver: (bytes: Uint8Array) => Promise<boolean>,
  ) => Promise<boolean>,
  apply: (bytes: Uint8Array) => Promise<boolean>,
) {
  const token = await matching();
  if (!token) return false;
  return read(token, async (bytes) => {
    if ((await matching()) !== token) return false;
    return apply(bytes);
  });
}
