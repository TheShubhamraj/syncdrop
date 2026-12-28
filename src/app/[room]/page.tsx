import { notFound } from "next/navigation";
import { validRoom } from "@/lib/shared";
import Workspace from "@/components/Workspace";
export default async function RoomPage({
  params,
}: {
  params: Promise<{ room: string }>;
}) {
  const { room } = await params;
  if (!validRoom(room)) notFound();
  return <Workspace key={room} id={room} />;
}
