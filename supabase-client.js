import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';

export const SUPABASE_URL = 'https://kapfygnwwthhftfbaigx.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable__y40C5i4R_GkAmvMdew5JA_qTSq8MMd';

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true }
});

export async function ensureSession() {
  const { data } = await supabase.auth.getSession();
  if (data.session) return data.session;
  const { data: anon, error } = await supabase.auth.signInAnonymously();
  if (error) throw error;
  return anon.session;
}

export async function getMyDevice() {
  const { data, error } = await supabase
    .from('devices')
    .select('id, room_id, name, kind, status, battery_level, network_type, last_seen')
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function listRoomDevices(roomId) {
  const { data, error } = await supabase
    .from('devices')
    .select('id, name, kind, status, battery_level, network_type, last_seen')
    .eq('room_id', roomId);
  if (error) throw error;
  return data;
}

export async function createRoom(name, kind) {
  const { data, error } = await supabase.rpc('create_room', { p_name: name, p_kind: kind });
  if (error) throw error;
  return data;
}

export async function createPairingPin() {
  const { data, error } = await supabase.rpc('create_pairing_pin');
  if (error) throw error;
  return data;
}

export async function redeemPairingPin(pin, name, kind) {
  const { data, error } = await supabase.rpc('redeem_pairing_pin', { p_pin: pin, p_name: name, p_kind: kind });
  if (error) throw error;
  return data;
}

export async function setMyPresence(status, battery, network) {
  const { error } = await supabase.rpc('set_my_presence', {
    p_status: status, p_battery: battery, p_network: network
  });
  if (error) throw error;
}

export async function addClipboardItem(kind, content) {
  const { error } = await supabase.rpc('add_clipboard_item', { p_kind: kind, p_content: content });
  if (error) throw error;
}

export async function listClipboard(roomId) {
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await supabase
    .from('clipboard_items')
    .select('id, from_device, kind, content, created_at')
    .eq('room_id', roomId)
    .gte('created_at', since)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data;
}

export async function resetRoom() {
  const { error } = await supabase.rpc('reset_my_room');
  if (error) throw error;
}

export async function renameMyDevice(name) {
  const { error } = await supabase.rpc('rename_my_device', { p_name: name });
  if (error) throw error;
}

export async function leaveRoom() {
  const { error } = await supabase.rpc('leave_room');
  if (error) throw error;
}
