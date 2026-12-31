import { useCallback, useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Plus, Pencil, Trash2, Users, ShieldCheck, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { adminApi } from "@/lib/api/admin";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/useToast";
import { useConfirm } from "@/hooks/useConfirm";
import type { AdminUser, SystemSetting, UserStats } from "@/lib/types/admin";

const userFormSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(6).optional().or(z.literal("")),
  firstName: z.string().trim().min(1),
  lastName: z.string().trim().min(1),
  role: z.enum(["user", "admin"]),
});

type UserFormValues = z.infer<typeof userFormSchema>;

const EMPTY_FORM: UserFormValues = { email: "", password: "", firstName: "", lastName: "", role: "user" };

export default function AdminPanel() {
  const { user: currentUser } = useAuth();
  const { showToast } = useToast();
  const confirm = useConfirm();

  const [users, setUsers] = useState<AdminUser[]>([]);
  const [stats, setStats] = useState<UserStats | null>(null);
  const [settings, setSettings] = useState<Record<string, SystemSetting>>({});
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<AdminUser | null>(null);

  const form = useForm<UserFormValues>({ resolver: zodResolver(userFormSchema), defaultValues: EMPTY_FORM });

  const loadUsers = useCallback(async () => {
    const res = await adminApi.listUsers({ limit: 100 });
    if (res.data) setUsers(res.data.users);
  }, []);

  useEffect(() => {
    loadUsers();
    adminApi.getUserStats().then((res) => res.data && setStats(res.data));
    adminApi.getSystemSettings().then((res) => res.data && setSettings(res.data.settings));
  }, [loadUsers]);

  function openCreateDialog() {
    setEditingUser(null);
    form.reset(EMPTY_FORM);
    setDialogOpen(true);
  }

  function openEditDialog(user: AdminUser) {
    setEditingUser(user);
    form.reset({ email: user.email, password: "", firstName: user.firstName, lastName: user.lastName, role: user.role });
    setDialogOpen(true);
  }

  async function onSubmit(values: UserFormValues) {
    const payload = { ...values, password: values.password || undefined };
    const res = editingUser
      ? await adminApi.updateUser(editingUser.id, payload)
      : await adminApi.createUser({ ...payload, password: payload.password ?? "" });

    if (res.data) {
      showToast(editingUser ? "User updated" : "User created", "success");
      setDialogOpen(false);
      loadUsers();
    } else {
      showToast(res.error ?? "Failed to save user", "error");
    }
  }

  async function handleDelete(user: AdminUser) {
    if (!(await confirm(`Delete ${user.firstName} ${user.lastName}?`))) return;
    const res = await adminApi.deleteUser(user.id);
    if (res.data) {
      showToast("User deleted", "success");
      loadUsers();
    } else {
      showToast(res.error ?? "Failed to delete user", "error");
    }
  }

  async function handleSettingChange(key: string, value: string) {
    const res = await adminApi.updateSystemSetting(key, value);
    if (res.data) {
      setSettings((s) => ({ ...s, [key]: { ...s[key], value } }));
      showToast("Setting updated", "success");
    } else {
      showToast(res.error ?? "Failed to update setting", "error");
    }
  }

  return (
    <div className="grid gap-6">
      <h1 className="text-3xl font-bold tracking-tight">Admin Panel</h1>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Total users</CardTitle>
            <Users className="text-muted-foreground size-4" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats?.total ?? "—"}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Admins</CardTitle>
            <ShieldCheck className="text-muted-foreground size-4" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats?.admins ?? "—"}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">New this month</CardTitle>
            <UserPlus className="text-muted-foreground size-4" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats?.newThisMonth ?? "—"}</div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Users</CardTitle>
          <Button onClick={openCreateDialog}>
            <Plus /> Add user
          </Button>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Role</TableHead>
                <TableHead className="w-20" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.map((user) => (
                <TableRow key={user.id}>
                  <TableCell className="font-medium">
                    {user.firstName} {user.lastName}
                  </TableCell>
                  <TableCell>{user.email}</TableCell>
                  <TableCell>
                    <Badge variant={user.role === "admin" ? "default" : "secondary"}>{user.role}</Badge>
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="icon-sm" onClick={() => openEditDialog(user)}>
                        <Pencil />
                      </Button>
                      {user.id !== currentUser?.id && (
                        <Button variant="ghost" size="icon-sm" onClick={() => handleDelete(user)}>
                          <Trash2 />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>System settings</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:max-w-md">
          {settings.registration_enabled && (
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium">Registration enabled</p>
                <p className="text-muted-foreground text-xs">{settings.registration_enabled.description}</p>
              </div>
              <Select
                value={settings.registration_enabled.value}
                onValueChange={(v) => v && handleSettingChange("registration_enabled", v)}
              >
                <SelectTrigger className="w-28">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="true">Enabled</SelectItem>
                  <SelectItem value="false">Disabled</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
          {settings.max_users && (
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium">Max users</p>
                <p className="text-muted-foreground text-xs">{settings.max_users.description}</p>
              </div>
              <Input
                type="number"
                min={0}
                className="w-28"
                defaultValue={settings.max_users.value}
                onBlur={(e) => handleSettingChange("max_users", e.target.value)}
              />
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingUser ? "Edit user" : "New user"}</DialogTitle>
            <DialogDescription>
              {editingUser ? "Update this user's details." : "Create a new user account."}
            </DialogDescription>
          </DialogHeader>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="grid gap-4">
              <div className="grid grid-cols-2 gap-4">
                <FormField
                  control={form.control}
                  name="firstName"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>First name</FormLabel>
                      <FormControl>
                        <Input {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="lastName"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Last name</FormLabel>
                      <FormControl>
                        <Input {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
              <FormField
                control={form.control}
                name="email"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Email</FormLabel>
                    <FormControl>
                      <Input type="email" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="password"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{editingUser ? "New password (optional)" : "Password"}</FormLabel>
                    <FormControl>
                      <Input type="password" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="role"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Role</FormLabel>
                    <FormControl>
                      <Select value={field.value} onValueChange={field.onChange}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="user">User</SelectItem>
                          <SelectItem value="admin">Admin</SelectItem>
                        </SelectContent>
                      </Select>
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={form.formState.isSubmitting}>
                  {editingUser ? "Save changes" : "Create user"}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
