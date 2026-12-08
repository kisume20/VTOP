import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Phone, PhoneOff, Video, VideoOff } from 'lucide-react';
import { useSocket } from '../../context/SocketContext';
import { Avatar } from '../ui';
import { getIceConfig, stopMediaStream } from '../../lib/webrtc';

export function CallOverlay() {
  const { socket, incomingCall, clearIncomingCall } = useSocket();
  const [inCall, setInCall] = useState(false);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const cleanup = () => {
    pcRef.current?.close();
    pcRef.current = null;
    stopMediaStream(streamRef.current);
    streamRef.current = null;
    setInCall(false);
    clearIncomingCall();
  };

  useEffect(() => {
    if (!socket || !incomingCall) return;
    const onOffer = async (payload: { fromUserId: string; sdp: RTCSessionDescriptionInit }) => {
      if (!pcRef.current) return;
      await pcRef.current.setRemoteDescription(new RTCSessionDescription(payload.sdp));
      const answer = await pcRef.current.createAnswer();
      await pcRef.current.setLocalDescription(answer);
      socket.emit('webrtc:answer', { targetUserId: payload.fromUserId, sdp: answer, callId: incomingCall.callId });
    };
    const onIce = async (payload: { candidate: RTCIceCandidateInit }) => {
      if (pcRef.current && payload.candidate) {
        await pcRef.current.addIceCandidate(new RTCIceCandidate(payload.candidate)).catch(() => {});
      }
    };
    socket.on('webrtc:offer', onOffer);
    socket.on('webrtc:ice-candidate', onIce);
    return () => {
      socket.off('webrtc:offer', onOffer);
      socket.off('webrtc:ice-candidate', onIce);
    };
  }, [socket, incomingCall]);

  if (!incomingCall) return null;

  const acceptCall = async () => {
    try {
      const cfg = await getIceConfig();
      const pc = new RTCPeerConnection(cfg);
      pcRef.current = pc;

      const stream = await navigator.mediaDevices
        .getUserMedia({ audio: true, video: incomingCall.callType === 'video' })
        .catch(() => null);
      if (stream) {
        streamRef.current = stream;
        if (localVideoRef.current) localVideoRef.current.srcObject = stream;
        stream.getTracks().forEach((t) => pc.addTrack(t, stream));
      }

      pc.ontrack = (ev) => {
        if (remoteVideoRef.current && ev.streams[0]) {
          remoteVideoRef.current.srcObject = ev.streams[0];
        }
      };
      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          socket?.emit('webrtc:ice-candidate', {
            targetUserId: incomingCall.callerId,
            candidate: ev.candidate,
            callId: incomingCall.callId,
          });
        }
      };

      socket?.emit('call:accept', { targetUserId: incomingCall.callerId, callId: incomingCall.callId });
      setInCall(true);
    } catch {
      cleanup();
    }
  };

  const rejectOrEnd = () => {
    socket?.emit(inCall ? 'call:end' : 'call:reject', {
      targetUserId: incomingCall.callerId,
      callId: incomingCall.callId,
    });
    cleanup();
  };

  return (
    <div className="fixed inset-0 z-[95] bg-[#18191A] text-white flex flex-col items-center justify-between py-12 px-6">
      <div className="text-center">
        <Avatar src={incomingCall.callerAvatar} name={incomingCall.callerName} size="xl" className="mx-auto mb-3" />
        <h2 className="text-[22px] font-bold">{incomingCall.callerName}</h2>
        <p className="text-[15px] text-white/75 mt-1">
          {inCall
            ? 'Đang kết nối cuộc gọi...'
            : incomingCall.callType === 'video'
              ? 'Cuộc gọi video đến...'
              : 'Cuộc gọi thoại đến...'}
        </p>
      </div>

      {inCall && incomingCall.callType === 'video' && (
        <div className="relative w-full max-w-[420px] aspect-[3/4] rounded-2xl overflow-hidden bg-black">
          <video ref={remoteVideoRef} autoPlay playsInline className="w-full h-full object-cover" />
          <video
            ref={localVideoRef}
            autoPlay
            muted
            playsInline
            className="w-28 h-36 object-cover rounded-xl absolute bottom-3 right-3 border border-white/30"
          />
        </div>
      )}

      <div className="flex items-center gap-6">
        {!inCall ? (
          <>
            <button
              type="button"
              onClick={rejectOrEnd}
              aria-label="Từ chối"
              className="w-16 h-16 rounded-full bg-[#E41E3F] flex items-center justify-center cursor-pointer"
            >
              <PhoneOff className="w-7 h-7" />
            </button>
            <button
              type="button"
              onClick={acceptCall}
              aria-label="Chấp nhận"
              className="w-16 h-16 rounded-full bg-[#31A24C] flex items-center justify-center cursor-pointer"
            >
              <Phone className="w-7 h-7" />
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => {
                setMicOn((v) => !v);
                streamRef.current?.getAudioTracks().forEach((t) => (t.enabled = !micOn));
              }}
              aria-label="Bật/tắt micro"
              className="w-14 h-14 rounded-full bg-white/15 flex items-center justify-center cursor-pointer"
            >
              {micOn ? <Mic className="w-6 h-6" /> : <MicOff className="w-6 h-6 text-[#F35369]" />}
            </button>
            {incomingCall.callType === 'video' && (
              <button
                type="button"
                onClick={() => {
                  setCamOn((v) => !v);
                  streamRef.current?.getVideoTracks().forEach((t) => (t.enabled = !camOn));
                }}
                aria-label="Bật/tắt camera"
                className="w-14 h-14 rounded-full bg-white/15 flex items-center justify-center cursor-pointer"
              >
                {camOn ? <Video className="w-6 h-6" /> : <VideoOff className="w-6 h-6 text-[#F35369]" />}
              </button>
            )}
            <button
              type="button"
              onClick={rejectOrEnd}
              aria-label="Kết thúc cuộc gọi"
              className="w-16 h-16 rounded-full bg-[#E41E3F] flex items-center justify-center cursor-pointer"
            >
              <PhoneOff className="w-7 h-7" />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
