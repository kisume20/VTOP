import type { Server } from 'socket.io';

let ioInstance: Server | null = null;

// Live room real viewer tracking: roomId -> Set<socketId> (and userId map)
export const liveRoomViewers = new Map<string, Map<string, string>>(); // roomId -> Map<socketId, userId>

export function setSocketServer(io: Server): void {
  ioInstance = io;
}

export function getSocketServer(): Server | null {
  return ioInstance;
}

export function emitToUser(userId: string, event: string, payload: unknown): void {
  ioInstance?.to(`user:${userId}`).emit(event, payload);
}

export function emitToConversation(conversationId: string, event: string, payload: unknown): void {
  ioInstance?.to(`conv:${conversationId}`).emit(event, payload);
}

export function emitToLiveRoom(roomId: string, event: string, payload: unknown): void {
  ioInstance?.to(`live:${roomId}`).emit(event, payload);
}

export function broadcastGlobal(event: string, payload: unknown): void {
  ioInstance?.emit(event, payload);
}

export function getRealViewerCount(roomId: string): number {
  const map = liveRoomViewers.get(roomId);
  if (!map) return 0;
  return new Set(map.values()).size;
}
