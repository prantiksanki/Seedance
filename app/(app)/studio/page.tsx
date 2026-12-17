import { Suspense } from "react";
import { Studio } from "@/components/studio";

export const metadata = { title: "Create video" };

export default function Page() {
  return (
    <Suspense>
      <Studio />
    </Suspense>
  );
}
