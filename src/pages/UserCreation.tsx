const USER_CREATION_URL = import.meta.env.VITE_USER_CREATION_URL || "";

export function UserCreation() {
  if (!USER_CREATION_URL) return null;
  return (
    <div className="h-full">
      <iframe src={USER_CREATION_URL} style={{ border: "none", width: "100%", height: "inherit" }}></iframe>
    </div>
  );
}