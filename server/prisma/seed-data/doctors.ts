import { PlaceHolderImages, type ImagePlaceholder } from "@/lib/data/placeholder-images";

export type Doctor = {
  id: string;
  name: string;
  specialty: string;
  department: string[];
  qualifications: string;
  hospital: string;
  experience: string;
  overview: string;
  expertise: string[];
  image?: ImagePlaceholder;
}

export const doctorsList: Omit<Doctor, 'image'>[] = [
  // --- Orthopaedics ---
  {
    "id": "dr-mohamed-riyaz-vp",
    "name": "Dr Mohamed Riyaz VP",
    "specialty": "Orthopaedic Surgeon",
    "department": ["Orthopaedic"],
    "qualifications": "MBBS, D-Ortho, DNB Ortho, MNAMS, FASM Fellowship",
    "hospital": "Healfort Hospital",
    "experience": "15",
    "overview": "Senior Consultant and Head of Department – Orthopaedics.",
    "expertise": ["Orthopaedic Surgery"]
  },
  {
    "id": "dr-amal-raj",
    "name": "Dr Amal Raj",
    "specialty": "Orthopaedic Surgeon",
    "department": ["Orthopaedic"],
    "qualifications": "MBBS, DNB Ortho",
    "hospital": "Healfort Hospital",
    "experience": "8",
    "overview": "Consultant Orthopaedic Surgeon.",
    "expertise": ["Orthopaedic Surgery"]
  },
  {
    "id": "dr-jayesh-neerangat",
    "name": "Dr Jayesh Neerangat",
    "specialty": "Orthopaedic Surgeon",
    "department": ["Orthopaedic"],
    "qualifications": "MBBS, DNB Ortho",
    "hospital": "Healfort Hospital",
    "experience": "7",
    "overview": "Consultant Orthopaedic Surgeon.",
    "expertise": ["Orthopaedic Surgery"]
  },
  {
    "id": "dr-sahad-nv",
    "name": "Dr Sahad NV",
    "specialty": "Orthopaedic Surgeon",
    "department": ["Orthopaedic"],
    "qualifications": "MBBS, DNB Ortho",
    "hospital": "Healfort Hospital",
    "experience": "6",
    "overview": "Consultant Orthopaedic Surgeon.",
    "expertise": ["Orthopaedic Surgery"]
  },
  {
    "id": "dr-jayaram-t",
    "name": "Dr Jayaram T",
    "specialty": "Orthopaedic Surgeon",
    "department": ["Orthopaedic"],
    "qualifications": "MBBS, D-Ortho, DNB Ortho, MNAMS",
    "hospital": "Healfort Hospital",
    "experience": "10",
    "overview": "Consultant Orthopaedic Surgeon.",
    "expertise": ["Orthopaedic Surgery"]
  },
  {
    "id": "dr-sreejith-c-menon",
    "name": "Dr Sreejith C Menon",
    "specialty": "Spine Surgeon",
    "department": ["Spine Surgery"],
    "qualifications": "MS Ortho, DNB Ortho, FNB Spine Surgery, AO Spine Fellowship",
    "hospital": "Healfort Hospital",
    "experience": "13",
    "overview": "Consultant Spine Surgeon.",
    "expertise": ["Spine Surgery"]
  },

  // --- Neurology ---
  {
    "id": "dr-rajesh-nair-p",
    "name": "Dr Rajesh Nair P",
    "specialty": "Neurosurgeon",
    "department": ["Neurosurgery"],
    "qualifications": "MBBS, MS, MCh Neurosurgery",
    "hospital": "Healfort Hospital",
    "experience": "10",
    "overview": "Consultant Neurosurgeon.",
    "expertise": ["Neurosurgery"]
  },

  // --- Laser ---
  {
    "id": "Rishad-Neduvanchery",
    "name": "Dr. Rishad Neduvanchery",
    "specialty": "Laser Specialist Surgeon",
    "department": ["General & Laparoscopic Surgery"],
    "qualifications": "MBBS, MS, DNB, MRCS(Ed, UK), FIAGES. Senior Consultant General and Laparoscopic Surgeon, Laser Specialist.",
    "hospital": "Healfort Hospital",
    "experience": "4",
    "overview": "General & Laparoscopic Surgeon with expertise in laser treatments.",
    "expertise": ["Laparoscopic Surgery", "Laser Procedures"]
  },

  // --- ENT (Ear, Nose, and Throat) ---
  {
    "id": "dr-sana-saidali",
    "name": "Dr Sana Saidali",
    "specialty": "ENT Surgeon",
    "department": ["ENT"],
    "qualifications": "MBBS, MS ENT",
    "hospital": "Healfort Hospital",
    "experience": "9",
    "overview": "Consultant ENT Endoscopic Microscopic Surgeon.",
    "expertise": ["Endoscopic ENT Surgery"]
  },

  // --- General Medicine ---
  {
    "id": "dr-mubeena-p",
    "name": "Dr Mubeena P",
    "specialty": "Family Medicine",
    "department": ["General Medicine"],
    "qualifications": "MBBS, DNB FAMILY MEDICINE",
    "hospital": "Healfort Hospital",
    "experience": "2",
    "overview": "Family Medicine practitioner focusing on comprehensive primary care.",
    "expertise": ["Primary Care"]
  },
  {
    "id": "dr-baiju-mb",
    "name": "Dr Baiju MB",
    "specialty": "Physician & Diabetologist",
    "department": ["General Medicine"],
    "qualifications": "MBBS, MD General Medicine",
    "hospital": "Healfort Hospital",
    "experience": "15",
    "overview": "Physician and Diabetologist with extensive experience in managing lifestyle diseases.",
    "expertise": ["General Medicine", "Diabetes"]
  },

  {
    "id": "dr-girish-u",
    "name": "Dr Girish U",
    "specialty": "Dermatologist & Cosmetologist",
    "department": ["Dermatology"],
    "qualifications": "MBBS, MD(DVL)",
    "hospital": "Healfort Hospital",
    "experience": "11",
    "overview": "Dermatologist & Cosmetologist specializing in skin and aesthetic treatments.",
    "expertise": ["Dermatology", "Cosmetology"]
  },
  // --- Anesthesia ---
  {
    "id": "fiaz-hamsath",
    "name": "Dr Fiaz Hamzath",
    "specialty": "Anesthesiologist",
    "department": ["ICU", "Casualty & Emergency Medicine"],
    "qualifications": "MBBS, DA, DNB Anaesthesia",
    "hospital": "Healfort Hospital",
    "experience": "14",
    "overview": "Consultant Anesthesiologist providing critical care and emergency support.",
    "expertise": ["Anaesthesia"]
  },
  {
    "id": "dr-sreya-ravindran",
    "name": "Dr Sreya Ravindran",
    "specialty": "Pediatrician",
    "department": ["Paediatrics"],
    "qualifications": "MBBS, MD Pediatrics",
    "hospital": "Healfort Hospital",
    "experience": "5",
    "overview": "Consultant Pediatrician dedicated to child health and development.",
    "expertise": ["Child Health Care"]
  },
  {
    "id": "dr-sayyid-kasim-v",
    "name": "Dr Sayyid Kasim V",
    "specialty": "Dental Surgeon",
    "department": ["Oral and Maxillofacial Surgery"],
    "qualifications": "BDS, FMC (GER), DIMP",
    "hospital": "Healfort Hospital",
    "experience": "8",
    "overview": "Dental Surgeon specializing in facial procedures and oral care.",
    "expertise": ["Dental Surgery", "Facial Procedures"]
  },



  // --- REMS (Emergency & RMO) ---
  {
    "id": "dr-firoz",
    "name": "Dr Firoz",
    "specialty": "Resident Medical Officer (RMO)",
    "department": ["Casualty & Emergency Medicine"],
    "qualifications": "MBBS",
    "hospital": "Healfort Hospital",
    "experience": "5",
    "overview": "Resident Medical Officer in Emergency Department.",
    "expertise": ["Emergency Medicine"]
  },
  {
    "id": "dr-farhaz",
    "name": "Dr Farhaz",
    "specialty": "Resident Medical Officer (RMO)",
    "department": ["Casualty & Emergency Medicine"],
    "qualifications": "MBBS",
    "hospital": "Healfort Hospital",
    "experience": "3",
    "overview": "Resident Medical Officer in Emergency Department.",
    "expertise": ["Emergency Medicine"]
  },
  {
    "id": "dr-sam",
    "name": "Dr Sam",
    "specialty": "Resident Medical Officer (RMO)",
    "department": ["Casualty & Emergency Medicine"],
    "qualifications": "MBBS",
    "hospital": "Healfort Hospital",
    "experience": "4",
    "overview": "Resident Medical Officer in Emergency Department.",
    "expertise": ["Emergency Medicine"]
  },

  // --- Physiotherapy ---
  {
    "id": "dr-asha-ratheesh",
    "name": "Asha Ratheesh (PT)",
    "specialty": "Physiotherapist",
    "department": ["Physiotherapy & Rehabilitation Center"],
    "qualifications": "BPT, CDNT, Fellowship in Sports Physiotherapy",
    "hospital": "Healfort Hospital",
    "experience": "7",
    "overview": "Sports Physiotherapist with a focus on rehabilitation and mobility.",
    "expertise": ["Sports Physiotherapy", "Dry Needling"]
  },
  {
    "id": "dr-ratheesh",
    "name": "Ratheesh",
    "specialty": "Physiotherapist",
    "department": ["Physiotherapy & Rehabilitation Center"],
    "qualifications": "MPT Ortho, CDNP, Manual Therapy (FIMT)",
    "hospital": "Healfort Hospital",
    "experience": "8",
    "overview": "Orthopaedic Physiotherapist specializing in musculoskeletal recovery.",
    "expertise": ["Musculoskeletal Physiotherapy", "Sports Rehabilitation"]
  },

  // --- Nutrition ---
  {
    "id": "jadeer-maliyakkal",
    "name": "Jadeer Maliyakkal",
    "specialty": "Nutritionist",
    "department": ["Nutrition & Dietetics"],
    "qualifications": "MSc Clinical Nutrition, BSc Nutrition & Dietetics, Diploma in Food Processing",
    "hospital": "Healfort Hospital",
    "experience": "6",
    "overview": "Clinical Nutritionist providing personalized diet planning for better recovery.",
    "expertise": ["Clinical Nutrition", "Diet Planning"]
  },
];

export const getDoctorData = (): Doctor[] => {
  return doctorsList.map((doc) => {
    const image = PlaceHolderImages.find((img) => img.id === doc.id);
    return { ...doc, image };
  });
}
