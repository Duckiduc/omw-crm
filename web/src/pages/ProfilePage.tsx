import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ChangePasswordForm } from "@/components/ChangePasswordForm";
import { useAuth } from "@/hooks/useAuth";

export default function ProfilePage() {
  const { user } = useAuth();

  return (
    <div className="grid max-w-2xl gap-6">
      <h1 className="text-3xl font-bold tracking-tight">Profile</h1>

      <Card>
        <CardHeader>
          <CardTitle>Profile information</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-4">
          <div className="grid gap-1.5">
            <Label>First name</Label>
            <Input readOnly value={user?.firstName ?? ""} />
          </div>
          <div className="grid gap-1.5">
            <Label>Last name</Label>
            <Input readOnly value={user?.lastName ?? ""} />
          </div>
          <div className="col-span-2 grid gap-1.5">
            <Label>Email</Label>
            <Input readOnly value={user?.email ?? ""} />
          </div>
          <div className="grid gap-1.5">
            <Label>Role</Label>
            <Input readOnly value={user?.role ?? ""} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Security</CardTitle>
        </CardHeader>
        <CardContent>
          <ChangePasswordForm />
        </CardContent>
      </Card>
    </div>
  );
}
