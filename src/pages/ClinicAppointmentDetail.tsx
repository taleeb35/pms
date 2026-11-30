import { useState, useEffect } from "react";
import LabOrdersCard from "@/components/labs/LabOrdersCard";
import IntakeFormCard from "@/components/intake/IntakeFormCard";
import AskReviewButton from "@/components/AskReviewButton";
import ShareInvoiceButton from "@/components/ShareInvoiceButton";
import VisitClaimCard from "@/components/insurance/VisitClaimCard";
import AppointmentLocation from "@/components/AppointmentLocation";
import { friendlyDate, friendlyTime } from "@/lib/datetime";
import { money, moneySymbol } from "@/lib/region";
import { confirmUnusualFee } from "@/lib/feeCheck";
import { useParams, useNavigate, Link, useLocation } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { UserX, CalendarIcon, Printer, ChevronUp, ChevronDown, MoreHorizontal, Phone, Mail, MapPin, User, FileText, Clock, CheckCircle, XCircle, Play, Receipt } from "lucide-react";
import { format, differenceInYears } from "date-fns";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { VisitHistory } from "@/components/VisitHistory";
import { PatientMedicalDocsView } from "@/components/PatientMedicalDocsView";
import { AppointmentTimeline } from "@/components/AppointmentTimeline";
import { calculatePregnancyDuration, calculateExpectedDueDate } from "@/lib/pregnancyUtils";
import { isTimeSlotAvailable } from "@/lib/appointmentUtils";
import { DoctorTimeSelect } from "@/components/DoctorTimeSelect";
import { logActivity } from "@/lib/activityLogger";
import { AIPrescriptionAssistant } from "@/components/AIPrescriptionAssistant";
import { AIVisitSummary } from "@/components/AIVisitSummary";
import { useClinicId } from "@/hooks/useClinicId";
import StartVideoConsultation from "@/components/StartVideoConsultation";
import { printAppointmentInvoice } from "@/lib/printAppointmentInvoice";
import { printAppointmentPrescription } from "@/lib/printAppointmentPrescription";
import OphthalmologyExamination, { OphthalmologyData } from "@/components/OphthalmologyExamination";
import { PrintReportDialog } from "@/components/PrintReportDialog";
import { FileBarChart } from "lucide-react";

interface Procedure {
  id: string;
  name: string;
  price: number;
}

interface ICDCode {
  id: string;
  code: string;
  description: string;
}

interface DiseaseTemplate {
  id: string;
  disease_name: string;
  prescription_template: string;
}

interface TestTemplate {
  id: string;
  title: string;
  description: string;
}

interface AppointmentData {
  id: string;
  patient_id: string;
  doctor_id: string;
  appointment_date: string;
  appointment_time: string;
  appointment_type: string | null;
  status: string;
  reason: string | null;
  notes: string | null;
  consultation_fee: number | null;
  other_fee: number | null;
  procedure_fee: number | null;
  procedure_id: string | null;
  icd_code_id: string | null;
  refund: number | null;
  confidential_notes: string | null;
  created_at: string;
  patients: {
    id: string;
    full_name: string;
    patient_id: string;
    date_of_birth: string;
    phone: string;
    email: string | null;
    gender: string;
    address: string | null;
    city: string | null;
    blood_group: string | null;
    pregnancy_start_date: string | null;
    allergies: string | null;
    major_diseases: string | null;
  };
  doctors: {
    profiles: {
      full_name: string;
    } | null;
    specialization: string;
  } | null;
}

const ClinicAppointmentDetail = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const { toast } = useToast();
  const { clinicId, isReceptionist, loading: clinicLoading } = useClinicId();
  
  // Determine base path based on current route
  const isReceptionistRoute = location.pathname.startsWith("/receptionist");
  const basePath = isReceptionistRoute ? "/receptionist" : "/clinic";
  
  const [appointment, setAppointment] = useState<AppointmentData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showReportDialog, setShowReportDialog] = useState(false);
  const [existingRecord, setExistingRecord] = useState<any>(null);
  
  // Doctor specialization
  const [isGynecologist, setIsGynecologist] = useState(false);
  const [isOphthalmologist, setIsOphthalmologist] = useState(false);
  const [ophthalmologyData, setOphthalmologyData] = useState<OphthalmologyData>({});
  
  // Pregnancy
  const [pregnancyStartDate, setPregnancyStartDate] = useState<Date>();
  const [pregnancyDatePopoverOpen, setPregnancyDatePopoverOpen] = useState(false);
  
  // Procedures & Templates
  const [procedures, setProcedures] = useState<Procedure[]>([]);
  const [selectedProcedure, setSelectedProcedure] = useState<string>("");
  const [procedureFee, setProcedureFee] = useState<string>("");
  const [icdCodes, setIcdCodes] = useState<ICDCode[]>([]);
  const [selectedICDCode, setSelectedICDCode] = useState<string>("");
  const [diseaseTemplates, setDiseaseTemplates] = useState<DiseaseTemplate[]>([]);
  const [selectedTemplate, setSelectedTemplate] = useState<string>("");
  const [testTemplates, setTestTemplates] = useState<TestTemplate[]>([]);
  const [selectedTestTemplate, setSelectedTestTemplate] = useState<string>("");
  
  // Next Visit
  const [nextVisitDate, setNextVisitDate] = useState<Date>();
  const [nextVisitTime, setNextVisitTime] = useState<string>("");
  const [datePopoverOpen, setDatePopoverOpen] = useState(false);
  
  // Form Data
  const [formData, setFormData] = useState({
    blood_pressure: "",
    temperature: "",
    pulse: "",
    weight: "",
    height: "",
    pain_scale: null as number | null,
    right_eye_vision: "",
    left_eye_vision: "",
    chief_complaint: "",
    patient_history: "",
    current_prescription: "",
    test_reports: "",
    next_visit_notes: "",
    consultation_fee: "",
    other_fee: "",
    refund: "",
    confidential_notes: "",
  });

  useEffect(() => {
    if (id && clinicId) {
      fetchAppointmentDetails();
    }
  }, [id, clinicId]);

  const fetchAppointmentDetails = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from("appointments")
        .select(`
          *,
          patients(
            id, full_name, patient_id, date_of_birth, phone, email, gender, 
            address, city, blood_group, pregnancy_start_date, allergies, major_diseases
          ),
          doctors(profiles(full_name), specialization)
        `)
        .eq("id", id)
        .single();

      if (error) throw error;
      setAppointment(data);
      
      // Fetch related data
      const [doctorFee, hasRecord] = await Promise.all([
        checkDoctorSpecialization(data.doctor_id),
        fetchExistingRecord(data.id),
        fetchPatientPregnancyDate(data.patient_id),
        fetchDiseaseTemplates(data.doctor_id),
        fetchTestTemplates(data.doctor_id),
      ]);
      // New visit: start the fee at the appointment's fee, or the doctor's default fee.
      if (!hasRecord) {
        const fee = Number(data.consultation_fee) > 0 ? Number(data.consultation_fee) : Number(doctorFee) || 0;
        if (fee > 0) setFormData((prev) => (prev.consultation_fee ? prev : { ...prev, consultation_fee: String(fee) }));
      }
    } catch (error: any) {
      console.error("Error fetching appointment:", error);
      toast({ title: "Error", description: "Failed to load appointment details", variant: "destructive" });
      navigate(`${basePath}/appointments`);
    } finally {
      setLoading(false);
    }
  };

  const checkDoctorSpecialization = async (doctorId: string) => {
    try {
      const { data, error } = await supabase
        .from("doctors")
        .select("specialization, consultation_fee, clinic_id")
        .eq("id", doctorId)
        .maybeSingle();

      if (error) throw error;

      const spec = data?.specialization?.toLowerCase() || "";
      setIsGynecologist(spec.includes("gynecologist"));
      setIsOphthalmologist(spec.includes("ophthal") || spec.includes("eye surgeon") || spec.includes("eye specialist") || spec === "eye doctor");

      // Fetch procedures
      fetchProcedures(doctorId);

      // Fetch ICD codes
      if (data?.clinic_id) {
        fetchICDCodes(data.clinic_id);
      }
      return data?.consultation_fee ?? null;
    } catch (error) {
      console.error("Error checking doctor specialization:", error);
      return null;
    }
  };

  const fetchProcedures = async (doctorId: string) => {
    const { data } = await supabase
      .from("procedures")
      .select("*")
      .eq("doctor_id", doctorId)
      .order("name");
    setProcedures(data || []);
  };

  const fetchICDCodes = async (cId: string) => {
    const { data } = await supabase
      .from("clinic_icd_codes")
      .select("*")
      .eq("clinic_id", cId)
      .order("code");
    setIcdCodes(data || []);
  };

  const fetchDiseaseTemplates = async (doctorId: string) => {
    try {
      const { data: doctorData } = await supabase
        .from("doctors")
        .select("clinic_id")
        .eq("id", doctorId)
        .maybeSingle();

      const { data: doctorTemplates } = await supabase
        .from("doctor_disease_templates")
        .select("id, disease_name, prescription_template")
        .eq("doctor_id", doctorId)
        .order("disease_name");

      let clinicTemplates: DiseaseTemplate[] = [];
      if (doctorData?.clinic_id) {
        const { data: cTemplates } = await supabase
          .from("doctor_disease_templates")
          .select("id, disease_name, prescription_template")
          .eq("clinic_id", doctorData.clinic_id)
          .is("doctor_id", null)
          .order("disease_name");
        clinicTemplates = (cTemplates || []).map(t => ({ ...t, disease_name: `${t.disease_name} (Clinic)` }));
      }

      const allTemplates = [...(doctorTemplates || []), ...clinicTemplates];
      const uniqueTemplates = allTemplates.filter((template, index, self) =>
        index === self.findIndex(t => t.id === template.id)
      );
      setDiseaseTemplates(uniqueTemplates);
    } catch (error) {
      console.error("Error fetching disease templates:", error);
    }
  };

  const fetchTestTemplates = async (doctorId: string) => {
    try {
      const { data: doctorData } = await supabase
        .from("doctors")
        .select("clinic_id")
        .eq("id", doctorId)
        .maybeSingle();

      const { data: doctorTemplates } = await supabase
        .from("doctor_test_templates")
        .select("id, title, description")
        .eq("doctor_id", doctorId)
        .order("title");

      let clinicTemplates: TestTemplate[] = [];
      if (doctorData?.clinic_id) {
        const { data: cTemplates } = await supabase
          .from("doctor_test_templates")
          .select("id, title, description")
          .eq("clinic_id", doctorData.clinic_id)
          .is("doctor_id", null)
          .order("title");
        clinicTemplates = cTemplates || [];
      }

      const allTemplates = [...(doctorTemplates || []), ...clinicTemplates];
      const uniqueTemplates = allTemplates.filter((template, index, self) =>
        index === self.findIndex(t => t.title === template.title)
      );
      setTestTemplates(uniqueTemplates);
    } catch (error) {
      console.error("Error fetching test templates:", error);
    }
  };

  const fetchPatientPregnancyDate = async (patientId: string) => {
    try {
      const { data } = await supabase
        .from("patients")
        .select("pregnancy_start_date")
        .eq("id", patientId)
        .single();

      if (data?.pregnancy_start_date) {
        setPregnancyStartDate(new Date(data.pregnancy_start_date));
      }
    } catch (error) {
      console.error("Error fetching pregnancy date:", error);
    }
  };

  const fetchExistingRecord = async (appointmentId: string) => {
    const { data, error } = await supabase
      .from("visit_records")
      .select("*")
      .eq("appointment_id", appointmentId)
      .maybeSingle();

    if (error && error.code !== 'PGRST116') {
      console.error("Error fetching visit record:", error);
      return true; // unknown: don't prefill over a record we couldn't read
    }

    if (data) {
      setExistingRecord(data);

      // Fetch appointment fees + patient-level confidential notes (lives on the patient profile)
      const [{ data: appointmentData }, { data: patientData }] = await Promise.all([
        supabase
          .from("appointments")
          .select("consultation_fee, other_fee, procedure_id, procedure_fee, icd_code_id, refund, patient_id")
          .eq("id", appointmentId)
          .single(),
        supabase
          .from("patients")
          .select("confidential_notes")
          .eq("id", appointment?.patient_id ?? data.patient_id)
          .maybeSingle(),
      ]);

      setFormData({
        blood_pressure: data.blood_pressure || "",
        temperature: data.temperature || "",
        pulse: data.pulse || "",
        weight: data.weight || "",
        height: data.height || "",
        pain_scale: data.pain_scale || null,
        right_eye_vision: data.right_eye_vision || "",
        left_eye_vision: data.left_eye_vision || "",
        chief_complaint: data.chief_complaint || "",
        patient_history: data.patient_history || "",
        current_prescription: data.current_prescription || "",
        test_reports: data.test_reports || "",
        next_visit_notes: data.next_visit_notes || "",
        consultation_fee: appointmentData?.consultation_fee?.toString() || "",
        other_fee: appointmentData?.other_fee?.toString() || "",
        refund: appointmentData?.refund?.toString() || "",
        confidential_notes: (patientData as any)?.confidential_notes || "",
      });

      setOphthalmologyData(((data as any).ophthalmology_data) || {});

      if (appointmentData?.procedure_id) {
        setSelectedProcedure(appointmentData.procedure_id);
        setProcedureFee(appointmentData.procedure_fee?.toString() || "");
      }

      if (appointmentData?.icd_code_id) {
        setSelectedICDCode(appointmentData.icd_code_id);
      }

      if (data.next_visit_date) {
        setNextVisitDate(new Date(data.next_visit_date));
      }
    }
    return !!data;
  };

  const calculateAge = (dob: string) => {
    return differenceInYears(new Date(), new Date(dob));
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case "scheduled": return "bg-blue-100 text-blue-800 border-blue-200";
      case "start": return "bg-yellow-100 text-yellow-800 border-yellow-200";
      case "completed": return "bg-purple-100 text-purple-800 border-purple-200";
      case "cancelled": return "bg-red-100 text-red-800 border-red-200";
      case "no_show": return "bg-gray-100 text-gray-700 border-gray-300";
      default: return "bg-gray-100 text-gray-800 border-gray-200";
    }
  };

  const handleTemplateChange = async (templateId: string) => {
    if (templateId && templateId !== "none") {
      const template = diseaseTemplates.find(t => t.id === templateId);
      if (template) {
        const { loadTemplateMedicines, formatMedicinesAsText } = await import("@/components/DiseaseTemplateMedicineEditor");
        const meds = await loadTemplateMedicines(templateId);
        const structuredText = formatMedicinesAsText(meds, template.prescription_template);
        const block = structuredText || template.prescription_template;
        setFormData(prev => {
          const existing = (prev.current_prescription || "").trim();
          const header = `--- ${template.disease_name} ---`;
          const next = existing
            ? `${existing}\n\n${header}\n${block}`
            : `${header}\n${block}`;
          return { ...prev, current_prescription: next };
        });
      }
    }
    setSelectedTemplate("");
  };

  const handleProcedureChange = (procedureId: string) => {
    setSelectedProcedure(procedureId);
    const procedure = procedures.find(p => p.id === procedureId);
    setProcedureFee(procedure ? procedure.price.toString() : "");
  };

  const handleTestTemplateChange = (templateId: string) => {
    setSelectedTestTemplate(templateId);
    if (templateId && templateId !== "none") {
      const template = testTemplates.find(t => t.id === templateId);
      if (template) {
        setFormData(prev => ({ ...prev, test_reports: template.description }));
      }
    }
  };

  const handleStatusChange = async (newStatus: "scheduled" | "start" | "completed" | "cancelled" | "no_show") => {
    if (!appointment) return;
    
    try {
      const updateData: any = { status: newStatus };
      if (newStatus === "start") {
        updateData.started_at = new Date().toISOString();
      } else if (newStatus === "completed") {
        updateData.completed_at = new Date().toISOString();
      }

      const { error } = await supabase
        .from("appointments")
        .update(updateData as any)
        .eq("id", appointment.id);

      if (error) throw error;

      await logActivity({
        action: newStatus === "cancelled" ? "appointment_cancelled" : 
               newStatus === "completed" ? "appointment_completed" : "appointment_status_changed",
        entityType: "appointment",
        entityId: appointment.id,
        details: {
          patient_name: appointment.patients.full_name,
          new_status: newStatus,
        },
      });

      toast({ title: "Success", description: "Status updated successfully" });
      fetchAppointmentDetails();
    } catch (error: any) {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    }
  };

  const handlePrint = () => {
    if (!appointment) return;
    const icd = icdCodes.find((c) => c.id === selectedICDCode);
    const docName = (appointment as any)?.doctors?.profiles?.full_name;
    const docSpec = (appointment as any)?.doctors?.specialization;
    printAppointmentPrescription({
      appointment: {
        id: appointment.id,
        appointment_date: appointment.appointment_date,
        appointment_time: appointment.appointment_time,
        appointment_type: appointment.appointment_type,
        doctor_id: appointment.doctor_id,
      },
      patient: {
        full_name: appointment.patients.full_name,
        patient_id: appointment.patients.patient_id,
        date_of_birth: appointment.patients.date_of_birth,
        gender: appointment.patients.gender,
        phone: appointment.patients.phone,
        address: appointment.patients.address,
        city: appointment.patients.city,
      },
      vitals: {
        blood_pressure: formData.blood_pressure,
        temperature: formData.temperature,
        pulse: formData.pulse,
        weight: formData.weight,
        height: formData.height,
        pain_scale: formData.pain_scale,
        right_eye_vision: formData.right_eye_vision,
        left_eye_vision: formData.left_eye_vision,
      },
      clinical: {
        chief_complaint: formData.chief_complaint,
        patient_history: formData.patient_history,
        current_prescription: formData.current_prescription,
        test_reports: formData.test_reports,
        next_visit_notes: formData.next_visit_notes,
        next_visit_date: nextVisitDate ? format(nextVisitDate, "yyyy-MM-dd") : null,
        icd_code: (icd as any)?.code || null,
        icd_description: icd?.description || null,
      },
      ophthalmology: ophthalmologyData as any,
      doctorName: docName,
      doctorSpecialization: docSpec,
    });
  };

  const handlePrintInvoice = () => {
    if (!appointment) return;
    const procName = procedures.find((p) => p.id === selectedProcedure)?.name || null;
    const docName = (appointment as any)?.doctors?.profiles?.full_name;
    const docSpec = (appointment as any)?.doctors?.specialization;
    printAppointmentInvoice({
      appointment: {
        id: appointment.id,
        appointment_date: appointment.appointment_date,
        appointment_time: appointment.appointment_time,
        appointment_type: appointment.appointment_type,
        doctor_id: appointment.doctor_id,
      },
      patient: {
        full_name: appointment.patients.full_name,
        patient_id: appointment.patients.patient_id,
        date_of_birth: appointment.patients.date_of_birth,
        gender: appointment.patients.gender,
        phone: appointment.patients.phone,
        address: appointment.patients.address,
        city: appointment.patients.city,
      },
      vitals: {
        blood_pressure: formData.blood_pressure,
        temperature: formData.temperature,
        pulse: formData.pulse,
        weight: formData.weight,
        height: formData.height,
        pain_scale: formData.pain_scale,
        right_eye_vision: formData.right_eye_vision,
        left_eye_vision: formData.left_eye_vision,
      },
      fees: {
        consultation_fee: formData.consultation_fee,
        procedure_fee: procedureFee,
        procedure_name: procName,
        other_fee: formData.other_fee,
        refund: formData.refund,
      },
      doctorName: docName,
      doctorSpecialization: docSpec,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appointment) return;
    const feeOk = await confirmUnusualFee(formData.consultation_fee, (appointment as any).doctor_id);
    if (!feeOk) return;

    setSaving(true);
    try {
      const visitData = {
        appointment_id: appointment.id,
        patient_id: appointment.patient_id,
        doctor_id: appointment.doctor_id,
        blood_pressure: formData.blood_pressure,
        temperature: formData.temperature,
        pulse: formData.pulse,
        weight: formData.weight,
        height: formData.height,
        pain_scale: formData.pain_scale,
        right_eye_vision: formData.right_eye_vision || null,
        left_eye_vision: formData.left_eye_vision || null,
        chief_complaint: formData.chief_complaint,
        patient_history: formData.patient_history,
        current_prescription: formData.current_prescription,
        test_reports: formData.test_reports,
        next_visit_notes: formData.next_visit_notes,
        next_visit_date: nextVisitDate ? format(nextVisitDate, "yyyy-MM-dd") : null,
        ophthalmology_data: ophthalmologyData as any,
      } as any;

      let error;
      if (existingRecord) {
        ({ error } = await supabase.from("visit_records").update(visitData).eq("id", existingRecord.id));
      } else {
        ({ error } = await supabase.from("visit_records").insert([visitData]));
      }

      if (error) throw error;

      // Update appointment fees
      const consultationFee = formData.consultation_fee ? parseFloat(formData.consultation_fee) : 0;
      const otherFee = formData.other_fee ? parseFloat(formData.other_fee) : 0;
      const procFee = procedureFee ? parseFloat(procedureFee) : 0;
      const refundAmount = formData.refund ? parseFloat(formData.refund) : 0;

      const appointmentUpdate: any = {
        consultation_fee: consultationFee,
        other_fee: otherFee,
        refund: refundAmount,
        status: 'completed',
        completed_at: new Date().toISOString(),
        icd_code_id: selectedICDCode || null,
      };

      if (selectedProcedure) {
        appointmentUpdate.procedure_id = selectedProcedure;
        appointmentUpdate.procedure_fee = procFee;
      }

      const { error: feeError } = await supabase
        .from("appointments")
        .update(appointmentUpdate)
        .eq("id", appointment.id);

      if (feeError) throw feeError;

      // Log fee changes
      const feeChanges: Array<{ field: string; oldV: number; newV: number }> = [
        { field: "consultation_fee", oldV: Number(appointment.consultation_fee || 0), newV: consultationFee },
        { field: "other_fee", oldV: Number(appointment.other_fee || 0), newV: otherFee },
        { field: "procedure_fee", oldV: Number(appointment.procedure_fee || 0), newV: procFee },
      ];
      for (const c of feeChanges) {
        if (c.oldV !== c.newV) {
          await logActivity({
            action: "fee_updated",
            entityType: "appointment",
            entityId: appointment.id,
            details: { field: c.field, old_value: c.oldV, new_value: c.newV, patient_name: appointment.patients.full_name },
          });
        }
      }
      const oldRefund = Number(appointment.refund || 0);
      if (oldRefund !== refundAmount && refundAmount > 0) {
        await logActivity({
          action: "refund_applied",
          entityType: "appointment",
          entityId: appointment.id,
          details: { field: "refund", old_value: oldRefund, new_value: refundAmount, refund_amount: refundAmount, patient_name: appointment.patients.full_name },
        });
      }

      // Confidential notes now live on the patient profile (shared across all appointments)
      const { error: noteError } = await supabase
        .from("patients")
        .update({ confidential_notes: formData.confidential_notes || null })
        .eq("id", appointment.patient_id);
      if (noteError) throw noteError;

      // Update pregnancy date if gynecologist
      if (isGynecologist && pregnancyStartDate) {
        await supabase
          .from("patients")
          .update({ pregnancy_start_date: format(pregnancyStartDate, "yyyy-MM-dd") })
          .eq("id", appointment.patient_id);
      }

      // Create follow-up appointment if next visit date is set
      if (nextVisitDate) {
        const followUpDate = format(nextVisitDate, "yyyy-MM-dd");
        const followUpTime = nextVisitTime || appointment.appointment_time;

        const { available } = await isTimeSlotAvailable(appointment.doctor_id, followUpDate, followUpTime);

        if (available) {
          await supabase.from("appointments").insert({
            patient_id: appointment.patient_id,
            doctor_id: appointment.doctor_id,
            appointment_date: followUpDate,
            appointment_time: followUpTime,
            duration_minutes: 30,
            status: "scheduled",
            reason: "Follow-up visit",
            notes: formData.next_visit_notes || null,
          });
        }
      }

      toast({
        title: "Success",
        description: `Visit record ${existingRecord ? 'updated' : 'saved'} successfully`,
      });

      fetchAppointmentDetails();
    } catch (error: any) {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  if (loading || clinicLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-64" />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-4">
            <Skeleton className="h-48" />
            <Skeleton className="h-64" />
          </div>
          <div className="space-y-4">
            <Skeleton className="h-48" />
            <Skeleton className="h-32" />
          </div>
        </div>
      </div>
    );
  }

  if (!appointment) {
    return <div className="text-center py-8 text-muted-foreground">Appointment not found</div>;
  }

  return (
    <div className="space-y-6">
      {/* Breadcrumb & Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <Breadcrumb>
            <BreadcrumbList>
              <BreadcrumbItem>
                <BreadcrumbLink asChild>
                  <Link to={`${basePath}/appointments`}>Appointments</Link>
                </BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <BreadcrumbPage>#{appointment.patients.patient_id}</BreadcrumbPage>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>

          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold">#{appointment.patients.patient_id}</h1>
            <Badge variant="outline" className={cn("capitalize", getStatusColor(appointment.status))}>
              {appointment.status.replace("_", " ")}
            </Badge>
            <span className="text-muted-foreground">
              {friendlyDate(appointment.appointment_date)} at {friendlyTime(appointment.appointment_time)}
            </span>
          </div>
          {appointment.doctors && (
            <p className="text-sm text-muted-foreground">
              Doctor: {appointment.doctors.profiles?.full_name || "Unknown"} ({appointment.doctors.specialization})
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <AIVisitSummary
            patientName={appointment.patients.full_name}
            patientAge={differenceInYears(new Date(), new Date(appointment.patients.date_of_birth))}
            patientGender={appointment.patients.gender}
            bloodGroup={appointment.patients.blood_group}
            allergies={appointment.patients.allergies}
            diseases={appointment.patients.major_diseases}
            chiefComplaint={formData.chief_complaint}
            diagnosis={icdCodes.find(c => c.id === selectedICDCode)?.description}
            prescription={formData.current_prescription}
            vitalSigns={[
              formData.blood_pressure && `BP: ${formData.blood_pressure}`,
              formData.temperature && `Temp: ${formData.temperature}°F`,
              formData.pulse && `Pulse: ${formData.pulse}`,
              formData.weight && `Weight: ${formData.weight}kg`,
              formData.height && `Height: ${formData.height}cm`,
            ].filter(Boolean).join(", ") || undefined}
            testReports={formData.test_reports}
            nextVisitNotes={formData.next_visit_notes}
            nextVisitDate={nextVisitDate ? format(nextVisitDate, "PPP") : undefined}
          />
          {appointment.appointment_type === "video_consultation" && (
            <StartVideoConsultation
              appointmentId={appointment.id}
              doctorId={appointment.doctor_id}
              patientId={appointment.patient_id}
              patientName={appointment.patients.full_name}
              patientPhone={appointment.patients.phone}
            />
          )}
          <Button variant="outline" size="sm" onClick={handlePrint}>
            <Printer className="h-4 w-4 mr-2" />
            Print Prescription
          </Button>
          <AskReviewButton doctorId={appointment.doctor_id} patient={appointment.patients} appointmentId={appointment.id} />
          <Button variant="outline" size="sm" onClick={() => setShowReportDialog(true)} className="border-teal-600 text-teal-700 hover:bg-teal-600 hover:text-white">
            <FileBarChart className="h-4 w-4 mr-2" />
            Generate Report
          </Button>
          {appointment.status === "completed" && (
            <>
            <Button size="sm" onClick={handlePrintInvoice} className="bg-emerald-600 hover:bg-emerald-700 text-white">
              <Receipt className="h-4 w-4 mr-2" />
              Print Invoice
            </Button>
            <ShareInvoiceButton appointmentId={appointment.id} patient={appointment.patients} />
            </>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm">
                More actions
                <MoreHorizontal className="h-4 w-4 ml-2" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {appointment.status === "scheduled" && (
                <DropdownMenuItem onClick={() => handleStatusChange("start")}>
                  <Play className="h-4 w-4 mr-2" /> Start
                </DropdownMenuItem>
              )}
              {(appointment.status === "scheduled" || appointment.status === "start") && (
                <DropdownMenuItem onClick={() => handleStatusChange("completed")}>
                  <CheckCircle className="h-4 w-4 mr-2" /> Mark Completed
                </DropdownMenuItem>
              )}
              {(appointment.status === "scheduled" || appointment.status === "start") && (
                <DropdownMenuItem onClick={() => handleStatusChange("no_show")}>
                  <UserX className="h-4 w-4 mr-2" /> Mark No-show
                </DropdownMenuItem>
              )}
              {appointment.status !== "completed" && appointment.status !== "cancelled" && appointment.status !== "no_show" && (
                <DropdownMenuItem onClick={() => handleStatusChange("cancelled")} className="text-destructive">
                  <XCircle className="h-4 w-4 mr-2" /> Cancel Appointment
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Main Content - Two Column Layout */}
      <form onSubmit={handleSubmit}>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left Column - Main Content */}
          <div className="lg:col-span-2 space-y-6">
            {/* Intake form first, so it is easy to find before the visit */}
            <IntakeFormCard appointmentId={appointment.id} doctorId={appointment.doctor_id} appointmentDate={appointment.appointment_date} appointmentTime={appointment.appointment_time} patient={appointment.patients} canUseFiles={window.location.pathname.startsWith("/receptionist")} />
            {/* Visit Details Card */}
            <Card>
              <CardHeader className="pb-3">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <CardTitle className="flex items-center gap-2">
                    <Badge variant="outline" className="bg-yellow-100 text-yellow-800 border-yellow-200">
                      <FileText className="h-3 w-3 mr-1" />
                      {existingRecord ? "Update Visit" : "Record Visit"}
                    </Badge>
                  </CardTitle>
                </div>
              </CardHeader>
              <CardContent className="space-y-6">
                {/* Vitals Section */}
                <div>
                  <h4 className="font-medium mb-3 text-sm text-muted-foreground uppercase tracking-wide">Vitals</h4>
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                    <div>
                      <Label className="text-xs">Blood Pressure</Label>
                      <Input
                        placeholder="120/80"
                        value={formData.blood_pressure}
                        onChange={(e) => setFormData({...formData, blood_pressure: e.target.value})}
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Temperature</Label>
                      <Input
                        placeholder="98.6°F"
                        value={formData.temperature}
                        onChange={(e) => setFormData({...formData, temperature: e.target.value})}
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Pulse</Label>
                      <Input
                        placeholder="72 bpm"
                        value={formData.pulse}
                        onChange={(e) => setFormData({...formData, pulse: e.target.value})}
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Weight (kg)</Label>
                      <Input
                        placeholder="70"
                        type="number"
                        step="0.1"
                        value={formData.weight}
                        onChange={(e) => setFormData({...formData, weight: e.target.value})}
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Height (cm)</Label>
                      <Input
                        placeholder="170"
                        type="number"
                        step="0.1"
                        value={formData.height}
                        onChange={(e) => setFormData({...formData, height: e.target.value})}
                      />
                    </div>
                    <div>
                      <Label className="text-xs">BMI</Label>
                      <div className="h-9 px-3 py-2 rounded-md border border-input bg-muted flex items-center text-sm">
                        {(() => {
                          const weight = parseFloat(formData.weight);
                          const heightCm = parseFloat(formData.height);
                          if (weight > 0 && heightCm > 0) {
                            const heightM = heightCm / 100;
                            const bmi = weight / (heightM * heightM);
                            return <span className="font-medium">{bmi.toFixed(1)}</span>;
                          }
                          return <span className="text-muted-foreground">—</span>;
                        })()}
                      </div>
                    </div>
                    {isOphthalmologist ? (
                      <>
                        <div>
                          <Label className="text-xs">Right Eye Vision</Label>
                          <Input
                            placeholder="6/6"
                            value={formData.right_eye_vision}
                            onChange={(e) => setFormData({...formData, right_eye_vision: e.target.value})}
                          />
                        </div>
                        <div>
                          <Label className="text-xs">Left Eye Vision</Label>
                          <Input
                            placeholder="6/6"
                            value={formData.left_eye_vision}
                            onChange={(e) => setFormData({...formData, left_eye_vision: e.target.value})}
                          />
                        </div>
                      </>
                    ) : (
                      <div className="col-span-full">
                        <Label className="text-xs">Pain Scale (0-10)</Label>
                        <div className="flex items-center gap-4 mt-2">
                          <Slider
                            value={formData.pain_scale ? [formData.pain_scale] : [0]}
                            onValueChange={(value) => setFormData({...formData, pain_scale: value[0] === 0 ? null : value[0]})}
                            max={10}
                            min={0}
                            step={1}
                            className="flex-1"
                          />
                          <span className="font-medium w-8 text-center">{formData.pain_scale || 0}</span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Ophthalmology Examination - eye specialists only */}
                {isOphthalmologist && (
                  <OphthalmologyExamination value={ophthalmologyData} onChange={setOphthalmologyData} />
                )}

                {/* Chief Complaint */}
                <div>
                  <Label className="text-xs">Chief Complaint</Label>
                  <Textarea
                    placeholder="Patient's main complaint..."
                    value={formData.chief_complaint}
                    onChange={(e) => setFormData({...formData, chief_complaint: e.target.value})}
                    rows={3}
                  />
                </div>

                {/* ICD Code */}
                {icdCodes.length > 0 && (
                  <div>
                    <Label className="text-xs">ICD Code</Label>
                    <Select value={selectedICDCode} onValueChange={setSelectedICDCode}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select ICD code..." />
                      </SelectTrigger>
                      <SelectContent>
                        {icdCodes.map((code) => (
                          <SelectItem key={code.id} value={code.id}>
                            {code.code} - {code.description}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                {/* Prescription Template & Content */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <Label className="text-xs">Prescription</Label>
                    {diseaseTemplates.length > 0 && (
                      <Select value={selectedTemplate || "none"} onValueChange={handleTemplateChange}>
                        <SelectTrigger className="w-56 h-8">
                          <SelectValue placeholder="Append template..." />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">-- Append (pick multiple) --</SelectItem>
                          {diseaseTemplates.map((t) => (
                            <SelectItem key={t.id} value={t.id}>{t.disease_name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                  <AIPrescriptionAssistant
                    chiefComplaint={formData.chief_complaint}
                    diagnosis={icdCodes.find(c => c.id === selectedICDCode)?.description}
                    patientAge={appointment?.patients ? differenceInYears(new Date(), new Date(appointment.patients.date_of_birth)) : 0}
                    patientGender={appointment?.patients?.gender || "unknown"}
                    allergies={appointment?.patients?.allergies}
                    diseases={appointment?.patients?.major_diseases}
                    vitalSigns={[
                      formData.blood_pressure && `BP: ${formData.blood_pressure}`,
                      formData.temperature && `Temp: ${formData.temperature}°F`,
                      formData.pulse && `Pulse: ${formData.pulse}`,
                      formData.weight && `Weight: ${formData.weight}kg`,
                    ].filter(Boolean).join(", ") || undefined}
                    onApplySuggestion={(text) => setFormData(prev => ({ ...prev, current_prescription: text }))}
                  />
                  <Textarea
                    placeholder="Enter prescription..."
                    value={formData.current_prescription}
                    onChange={(e) => setFormData({...formData, current_prescription: e.target.value})}
                    rows={6}
                  />
                </div>

                {/* Payment Section */}
                <div>
                  <h4 className="font-medium mb-3 text-sm text-muted-foreground uppercase tracking-wide">Payment & Fees</h4>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <div>
                      <Label className="text-xs">Consultation Fee</Label>
                      <Input
                        type="number"
                        placeholder="0"
                        value={formData.consultation_fee}
                        onChange={(e) => setFormData({...formData, consultation_fee: e.target.value})}
                      />
                    </div>
                    {procedures.length > 0 && (
                      <>
                        <div>
                          <Label className="text-xs">Procedure</Label>
                          <Select value={selectedProcedure} onValueChange={handleProcedureChange}>
                            <SelectTrigger>
                              <SelectValue placeholder="Select..." />
                            </SelectTrigger>
                            <SelectContent>
                              {procedures.map((p) => (
                                <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div>
                          <Label className="text-xs">Procedure Fee</Label>
                          <Input
                            type="number"
                            placeholder="0"
                            value={procedureFee}
                            onChange={(e) => setProcedureFee(e.target.value)}
                          />
                        </div>
                      </>
                    )}
                    <div>
                      <Label className="text-xs">Other Fee</Label>
                      <Input
                        type="number"
                        placeholder="0"
                        value={formData.other_fee}
                        onChange={(e) => setFormData({...formData, other_fee: e.target.value})}
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Refund</Label>
                      <Input
                        type="number"
                        placeholder="0"
                        value={formData.refund}
                        onChange={(e) => setFormData({...formData, refund: e.target.value})}
                      />
                    </div>
                  </div>
                  <div className="mt-3 p-3 bg-muted rounded-lg">
                    <div className="flex justify-between text-sm">
                      <span>Total:</span>
                      <span className="font-bold">
                        {money((
                          (parseFloat(formData.consultation_fee) || 0) +
                          (parseFloat(procedureFee) || 0) +
                          (parseFloat(formData.other_fee) || 0) -
                          (parseFloat(formData.refund) || 0)
                        ))}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Confidential Notes — stored on the patient profile, shared across all visits */}
                <div>
                  <Label className="text-xs">Confidential Notes (Patient, Staff Only)</Label>
                  <p className="text-[11px] text-muted-foreground mb-1">
                    Shared across all visits for this patient.
                  </p>
                  <Textarea
                    placeholder="Internal notes about this patient..."
                    value={formData.confidential_notes}
                    onChange={(e) => setFormData({...formData, confidential_notes: e.target.value})}
                    rows={3}
                  />
                </div>

                {/* Submit Button */}
                <div className="flex justify-end gap-2 pt-4 border-t">
                  <Button type="button" variant="outline" onClick={() => navigate(`${basePath}/appointments`)}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={saving}>
                    {saving ? "Saving..." : existingRecord ? "Update Visit" : "Save Visit"}
                  </Button>
                </div>
              </CardContent>
            </Card>

            {/* Timeline */}
            <AppointmentTimeline
              appointmentId={appointment.id}
              patientId={appointment.patient_id}
              patientName={appointment.patients.full_name}
              doctorId={appointment.doctor_id}
            />
          </div>

          {/* Right Column - Sidebar */}
          <div className="space-y-6">
            <AppointmentLocation appointmentId={appointment.id} doctorId={appointment.doctor_id} />
            {/* Patient Info */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium">Patient</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center">
                    <User className="h-5 w-5 text-primary" />
                  </div>
                  <div>
                    <Link 
                      to={`${basePath}/patients/${appointment.patient_id}`}
                      className="font-medium hover:underline"
                    >
                      {appointment.patients.full_name}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      {appointment.patients.patient_id} • {calculateAge(appointment.patients.date_of_birth)} years • {appointment.patients.gender}
                    </p>
                  </div>
                </div>

                <div className="space-y-2 text-sm">
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <Phone className="h-4 w-4" />
                    <span>{appointment.patients.phone}</span>
                  </div>
                  {appointment.patients.email && (
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <Mail className="h-4 w-4" />
                      <span>{appointment.patients.email}</span>
                    </div>
                  )}
                  {appointment.patients.address && (
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <MapPin className="h-4 w-4" />
                      <span>{appointment.patients.address}</span>
                    </div>
                  )}
                </div>

                {appointment.patients.allergies && (
                  <div className="p-2 bg-red-50 rounded text-sm">
                    <span className="font-medium text-red-700">Allergies:</span>
                    <p className="text-red-600">{appointment.patients.allergies}</p>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Pregnancy Tracking */}
            {isGynecologist && (
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-medium">Pregnancy Tracking</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div>
                    <Label className="text-xs">Last Menstrual Period</Label>
                    <Popover open={pregnancyDatePopoverOpen} onOpenChange={setPregnancyDatePopoverOpen}>
                      <PopoverTrigger asChild>
                        <Button variant="outline" className="w-full justify-start text-left font-normal">
                          <CalendarIcon className="mr-2 h-4 w-4" />
                          {pregnancyStartDate ? format(pregnancyStartDate, "PPP") : "Select date"}
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0" align="start">
                        <Calendar
                          mode="single"
                          selected={pregnancyStartDate}
                          onSelect={(date) => {
                            setPregnancyStartDate(date);
                            setPregnancyDatePopoverOpen(false);
                          }}
                          initialFocus
                        />
                      </PopoverContent>
                    </Popover>
                  </div>
                  {pregnancyStartDate && (
                    <div className="p-3 bg-pink-50 rounded-lg space-y-1">
                      <p className="text-sm"><strong>Duration:</strong> {calculatePregnancyDuration(pregnancyStartDate.toISOString())}</p>
                      <p className="text-sm"><strong>EDD:</strong> {(() => {
                        const edd = calculateExpectedDueDate(pregnancyStartDate.toISOString());
                        return edd ? format(edd, "PPP") : "—";
                      })()}</p>
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            {/* Test Reports */}
            <Card>
              <CardHeader className="pb-3">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <CardTitle className="text-sm font-medium">Test Reports</CardTitle>
                  {testTemplates.length > 0 && (
                    <Select value={selectedTestTemplate} onValueChange={handleTestTemplateChange}>
                      <SelectTrigger className="w-32 h-7 text-xs">
                        <SelectValue placeholder="Template" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">None</SelectItem>
                        {testTemplates.map((t) => (
                          <SelectItem key={t.id} value={t.id}>{t.title}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </div>
              </CardHeader>
              <CardContent>
                <Textarea
                  placeholder="Recommended tests..."
                  value={formData.test_reports}
                  onChange={(e) => setFormData({...formData, test_reports: e.target.value})}
                  rows={3}
                />
              </CardContent>
            </Card>

            <LabOrdersCard patientId={appointment.patient_id} doctorId={appointment.doctor_id} appointmentId={appointment.id} patientName={appointment.patients.full_name}
              canUseFiles={window.location.pathname.startsWith("/receptionist")} />
            <VisitClaimCard appointmentId={appointment.id} doctorId={appointment.doctor_id} patientId={appointment.patient_id} />

            {/* Next Visit */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium">Next Visit</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div>
                  <Label className="text-xs">Date</Label>
                  <Popover open={datePopoverOpen} onOpenChange={setDatePopoverOpen}>
                    <PopoverTrigger asChild>
                      <Button variant="outline" className="w-full justify-start text-left font-normal">
                        <CalendarIcon className="mr-2 h-4 w-4" />
                        {nextVisitDate ? format(nextVisitDate, "PPP") : <span>Select date</span>}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <Calendar
                        mode="single"
                        selected={nextVisitDate}
                        onSelect={(date) => {
                          setNextVisitDate(date);
                          setDatePopoverOpen(false);
                        }}
                        disabled={(date) => date < new Date()}
                        initialFocus
                      />
                    </PopoverContent>
                  </Popover>
                </div>
                {nextVisitDate && (
                  <div>
                    <Label className="text-xs">Time</Label>
                    <DoctorTimeSelect
                      doctorId={appointment.doctor_id}
                      selectedDate={nextVisitDate}
                      value={nextVisitTime}
                      onValueChange={setNextVisitTime}
                    />
                  </div>
                )}
                <div>
                  <Label className="text-xs">Notes</Label>
                  <Textarea
                    placeholder="Follow-up notes..."
                    value={formData.next_visit_notes}
                    onChange={(e) => setFormData({...formData, next_visit_notes: e.target.value})}
                    rows={2}
                  />
                </div>
              </CardContent>
            </Card>

            {/* Medical Records */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium">Medical Records & Documents</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  <VisitHistory patientId={appointment.patient_id} currentAppointmentId={appointment.id} />
                  <PatientMedicalDocsView patientId={appointment.patient_id} />
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </form>
      <PrintReportDialog
        open={showReportDialog}
        onOpenChange={setShowReportDialog}
        appointment={appointment ? {
          id: appointment.id,
          appointment_date: appointment.appointment_date,
          appointment_time: appointment.appointment_time,
          doctor_id: appointment.doctor_id,
          patients: {
            full_name: appointment.patients.full_name,
            patient_id: appointment.patients.patient_id,
            phone: appointment.patients.phone,
            date_of_birth: appointment.patients.date_of_birth,
            gender: appointment.patients.gender,
          },
        } : null}
      />
    </div>
  );
};

export default ClinicAppointmentDetail;
