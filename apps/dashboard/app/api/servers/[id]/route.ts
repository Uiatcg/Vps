import { NextResponse } from "next/server";
import prisma from "@/src/lib/prisma";
import { authenticateRequest } from "@/src/lib/auth";
import { ServerStatus } from "@prisma/client";

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const server = await prisma.server.findUnique({
    where: { id: params.id },
    include: {
      node: { select: { id: true, name: true, fqdn: true, ip: true, daemonPort: true, daemonKey: true } },
      egg: { select: { id: true, name: true } },
      allocations: true,
      backups: { orderBy: { createdAt: "desc" }, take: 10 },
      databases: true,
      schedules: { include: { tasks: true } },
      owner: { select: { id: true, username: true } },
    },
  });
  if (!server) return NextResponse.json({ message: "Not found" }, { status: 404 });
  return NextResponse.json(server);
}

export async function PUT(req: Request, { params }: { params: { id: string } }) {
  const auth = await authenticateRequest(req);
  if (!auth) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const server = await prisma.server.update({
    where: { id: params.id },
    data: { name: body.name, description: body.description },
  });

  await prisma.activityLog.create({
    data: { serverId: params.id, userId: auth.user.id, title: "Server Updated", detail: "Server settings modified", status: "SUCCESS" },
  });

  return NextResponse.json(server);
}

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  await prisma.server.delete({ where: { id: params.id } });
  return NextResponse.json({ success: true });
}

export async function POST(req: Request, { params }: { params: { id: string } }) {
  const auth = await authenticateRequest(req);
  if (!auth) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const { action } = body;

  const server = await prisma.server.findUnique({
    where: { id: params.id },
    include: { node: { select: { fqdn: true, ip: true, daemonPort: true, daemonKey: true } } },
  });
  if (!server) return NextResponse.json({ message: "Not found" }, { status: 404 });
  if (!server.containerId) return NextResponse.json({ message: "Container not provisioned" }, { status: 400 });

  const daemonUrl = server.node.fqdn || "http://" + (server.node.ip || "localhost") + ":" + (server.node.daemonPort || 8080);
  let daemonPath = "";
  let newStatus = "ONLINE";

  if (action === "start") { daemonPath = "/api/containers/" + server.containerId + "/start"; newStatus = "STARTING"; }
  else if (action === "stop") { daemonPath = "/api/containers/" + server.containerId + "/stop"; newStatus = "OFFLINE"; }
  else if (action === "restart") { daemonPath = "/api/containers/" + server.containerId + "/restart"; newStatus = "STARTING"; }
  else if (action === "kill") { daemonPath = "/api/containers/" + server.containerId + "/kill"; newStatus = "OFFLINE"; }
  else return NextResponse.json({ message: "Invalid action" }, { status: 400 });

  try {
    const res = await fetch(daemonUrl + daemonPath, {
      method: "POST", headers: { "x-daemon-key": server.node.daemonKey },
    });
    if (!res.ok) {
      const err = await res.text().catch(() => "daemon error");
      return NextResponse.json({ message: err }, { status: 502 });
    }
  } catch (e) {
    return NextResponse.json({ message: "Failed to contact daemon: " + (e instanceof Error ? e.message : String(e)) }, { status: 502 });
  }

  const updated = await prisma.server.update({
    where: { id: params.id },
    data: { status: newStatus as ServerStatus },
  });

  await prisma.activityLog.create({
    data: { serverId: params.id, userId: auth.user.id, title: "Server " + action, detail: "Server " + server.name + " action: " + action, status: "SUCCESS" },
  });

  return NextResponse.json({ server: updated });
}
