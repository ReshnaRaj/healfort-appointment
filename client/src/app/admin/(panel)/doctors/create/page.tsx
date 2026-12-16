'use client';

import { useRouter } from 'next/navigation';
import { Card, CardContent } from '@/components/ui/card';
import { DoctorForm } from '@/components/admin/doctors/doctor-form';

export default function CreateDoctorPage() {
  const router = useRouter();
  return <Card className="max-w-3xl"><CardContent className="pt-6"><DoctorForm onSaved={(id) => router.push(`/admin/doctors/${id}`)} /></CardContent></Card>;
}
