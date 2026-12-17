import { useState } from 'react';
import { Camera, KeyRound, Save } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { uploadPrivateFile } from '@/services/worksphere';
import { ROLE_LABELS, STORAGE_BUCKETS } from '@/constants/app';
import { formatDateIST } from '@/utils/ist';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input, Label } from '@/components/ui/Input';

export function ProfilePage() {
  const { profile, refreshProfile } = useAuth();
  const [fullName, setFullName] = useState(profile?.full_name || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [newPassword, setNewPassword] = useState('');
  const [saving, setSaving] = useState(false);

  if (!profile) return null;

  const handleAvatarUpload = async (file: File | undefined) => {
    if (!file) return;
    try {
      const path = await uploadPrivateFile(STORAGE_BUCKETS.PROFILE_PICTURES, profile.id, file);
      const { error } = await supabase
        .from('profiles')
        .update({ avatar_url: path })
        .eq('id', profile.id);
      if (error) throw error;
      await refreshProfile();
      toast.success('Profile picture updated');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Upload failed');
    }
  };

  const handleSaveProfile = async () => {
    setSaving(true);
    const { error } = await supabase
      .from('profiles')
      .update({ full_name: fullName.trim(), phone: phone || null })
      .eq('id', profile.id);
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    await refreshProfile();
    toast.success('Profile updated');
  };

  const handlePasswordChange = async () => {
    if (newPassword.length < 8) {
      toast.error('Password must be at least 8 characters');
      return;
    }
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      toast.error(error.message);
      return;
    }
    setNewPassword('');
    toast.success('Password updated successfully');
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-xl font-bold text-[#172033]">My Profile</h1>
        <p className="text-xs text-[#64748B]">Manage your personal contact information and password.</p>
      </div>

      <Card>
        <CardContent className="flex flex-wrap items-center gap-5 pt-6">
          <div className="relative">
            <Avatar name={profile.full_name} avatarPath={profile.avatar_url} size="lg" />
            <label className="absolute -bottom-1 -right-1 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-[#FCA622] text-[#010B1C] shadow hover:bg-[#E9982F]">
              <Camera className="h-3.5 w-3.5" />
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => handleAvatarUpload(e.target.files?.[0])}
              />
            </label>
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-[#172033]">{profile.full_name}</h2>
              <Badge tone="primary">{ROLE_LABELS[profile.role]}</Badge>
              <Badge tone="purple">{profile.department || 'Marketing'}</Badge>
            </div>
            <p className="text-xs text-[#64748B]">{profile.email}</p>
            <p className="mt-1 text-[11px] text-[#64748B]">
              Employee ID: <strong className="font-mono">{profile.employee_id || '—'}</strong> • Joined:{' '}
              {formatDateIST(profile.joining_date)}
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Personal Details</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Label>Full Name</Label>
              <Input value={fullName} onChange={(e) => setFullName(e.target.value)} />
            </div>
            <div>
              <Label>Phone Number</Label>
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
          </div>
          <Button size="sm" leftIcon={<Save className="h-4 w-4" />} onClick={handleSaveProfile} loading={saving}>
            Save Details
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Security — Update Password</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col sm:flex-row sm:flex-wrap sm:items-end gap-3">
          <div className="w-full sm:flex-1 sm:min-w-[220px]">
            <Label>New Password</Label>
            <Input
              type="password"
              placeholder="Minimum 8 characters"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
          </div>
          <Button size="sm" variant="outline" leftIcon={<KeyRound className="h-4 w-4" />} onClick={handlePasswordChange}>
            Update Password
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
