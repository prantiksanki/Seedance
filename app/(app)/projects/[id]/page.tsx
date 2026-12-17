import { ProjectEditor } from "@/components/project-editor";

export const metadata = { title: "Project editor" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ProjectEditor id={id} />;
}
