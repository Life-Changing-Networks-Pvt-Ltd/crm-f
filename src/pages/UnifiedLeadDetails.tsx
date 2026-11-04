import { useState, useEffect, useRef, type Dispatch, type SetStateAction } from "react"
import { useParams, useNavigate, useSearch } from "@tanstack/react-router"
import { useQueryClient } from "@tanstack/react-query"
import { useSelector } from "react-redux"
import { leadSummaryQueryOptions } from "@/lib/leadQueries"
import type { RootState } from "@/store"
import { Button } from "@/components/ui/button"
import { ArrowLeft, Eye, FileText, Headphones, Loader2, MessageSquare, Paperclip, X, Phone, Mail } from "lucide-react"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import api, { BACKEND_URL } from "@/services/api"
import { toast } from "sonner"
import Swal from "sweetalert2"
import { browserPhone } from "@/services/browserPhone"
import { can } from "@/lib/accessControl"
import { templateToHtml } from "@/features/email-marketing/pages/templateUtils"
import { PhonePreview } from "@/features/whatsapp-marketing/app/components/ui/phone-preview"

const dateTimeInputValue = (date: Date) => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  const hours = String(date.getHours()).padStart(2, "0")
  const minutes = String(date.getMinutes()).padStart(2, "0")
  return `${year}-${month}-${day}T${hours}:${minutes}`
}

const FOLLOW_UP_TYPES = ["Call", "WhatsApp", "Email", "Meeting", "Demo", "Other"]
const FOLLOW_UP_PRIORITIES = ["Low", "Normal", "High", "Urgent"]
const FOLLOW_UP_REMINDERS = [
  { value: "15_minutes", label: "15 minutes before" },
  { value: "30_minutes", label: "30 minutes before" },
  { value: "1_hour", label: "1 hour before" },
  { value: "1_day", label: "1 day before" },
]
const REMINDER_STATUSES = new Set(["Follow Up", "Demo follow-up", "Demo Scheduled"])

interface FollowUpForm {
  followUpRequired: boolean
  followUpDateTime: string
  followUpType: string
  followUpPriority: string
  followUpReminder: string
}

type StatusDetailsForm = {
  demoFollowUpDateTime: string
  note: string
  productService: string
  expectedDecisionDate: string
  demoDateTime: string
  demoMode: string
  meetingLink: string
  location: string
  reminder: string
  reason: string
  requirement: string
  estimatedDealValue: string
  expectedClosingDate: string
  committedProductService: string
  dealValue: string
  expectedCompletionDate: string
  convertedAt: string
  finalDealValue: string
}

const dateInputValue = (value?: string) => value ? new Date(value).toISOString().slice(0, 10) : ""
const formatCallDuration = (seconds = 0) => `${Math.floor(seconds / 60)}m ${seconds % 60}s`
const hasUsableTranscript = (value: unknown) => {
  const transcript = String(value ?? "").trim()
  return Boolean(transcript) && !["null", "undefined", "[null]", "n/a"].includes(transcript.toLowerCase())
}

const statusDetailsForm = (status: string, details?: any): StatusDetailsForm => {
  const saved = details?.status === status ? details : {}
  return {
    demoFollowUpDateTime: saved.demoFollowUpDateTime ? dateTimeInputValue(new Date(saved.demoFollowUpDateTime)) : "",
    note: saved.note || "",
    productService: saved.productService || "",
    expectedDecisionDate: dateInputValue(saved.expectedDecisionDate),
    demoDateTime: saved.demoDateTime ? dateTimeInputValue(new Date(saved.demoDateTime)) : "",
    demoMode: saved.demoMode || "Online",
    meetingLink: saved.meetingLink || "",
    location: saved.location || "",
    reminder: saved.reminder || "30_minutes",
    reason: saved.reason || "",
    requirement: saved.requirement || "",
    estimatedDealValue: saved.estimatedDealValue?.toString() || "",
    expectedClosingDate: dateInputValue(saved.expectedClosingDate),
    committedProductService: saved.committedProductService || "",
    dealValue: saved.dealValue?.toString() || "",
    expectedCompletionDate: dateInputValue(saved.expectedCompletionDate),
    convertedAt: dateInputValue(saved.convertedAt) || dateInputValue(new Date().toISOString()),
    finalDealValue: saved.finalDealValue?.toString() || "",
  }
}

const followUpFormFromLead = (lead: any): FollowUpForm => ({
  followUpRequired: lead?.followUpRequired === true
    || lead?.leadStatus === "Follow Up"
    || ["Pending", "Snoozed"].includes(lead?.status),
  followUpDateTime: lead?.followUpDateTime
    ? dateTimeInputValue(new Date(lead.followUpDateTime))
    : "",
  followUpType: lead?.followUpType || lead?.type || "Call",
  followUpPriority: lead?.followUpPriority || lead?.priority || "Normal",
  followUpReminder: lead?.followUpReminder || lead?.reminderBefore || "1_hour",
})

function NotificationToggle({
  label,
  enabled,
  disabled,
  loading,
  onClick,
}: {
  label: string
  enabled: boolean
  disabled: boolean
  loading: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      aria-label={`${label} automatic notifications ${enabled ? "on" : "off"}`}
      disabled={disabled}
      onClick={onClick}
      className="inline-flex h-10 items-center gap-2.5 rounded-md border bg-background px-3 text-sm font-medium shadow-sm transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60"
    >
      {loading ? (
        <Loader2 className="h-4 w-4 animate-spin text-primary" />
      ) : (
        <span
          className={`relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors ${enabled ? "bg-primary" : "bg-muted-foreground/35"}`}
          aria-hidden="true"
        >
          <span className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${enabled ? "translate-x-4" : "translate-x-0"}`} />
        </span>
      )}
      <span>{label}</span>
      <span className={`text-[10px] font-bold ${enabled ? "text-primary" : "text-muted-foreground"}`}>
        {enabled ? "ON" : "OFF"}
      </span>
    </button>
  )
}

export default function UnifiedLeadDetails() {
  const { type, id } = useParams({ strict: false }) as any
  const returnSearch = useSearch({ strict: false }) as Record<string, unknown>
  const leadType = type || "Company"
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  
  const { user: currentUser } = useSelector((state: RootState) => state.auth)
  
  const [lead, setLead] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [followUpForm, setFollowUpForm] = useState<FollowUpForm>(() => followUpFormFromLead(null))
  const [savingFollowUp, setSavingFollowUp] = useState(false)
  const [statusDetails, setStatusDetails] = useState<StatusDetailsForm>(() => statusDetailsForm("New"))
  const [savingStatusDetails, setSavingStatusDetails] = useState(false)
  const [selectedStatus, setSelectedStatus] = useState("New")
  const [generalNote, setGeneralNote] = useState("")
  const [savingGeneralNote, setSavingGeneralNote] = useState(false)
  const [followUpHistory, setFollowUpHistory] = useState<any[]>([])
  const [attachment, setAttachment] = useState<File | null>(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [messageChannel, setMessageChannel] = useState<"email" | "whatsapp" | null>(null)
  const [availableTemplates, setAvailableTemplates] = useState<any[]>([])
  const [selectedTemplateId, setSelectedTemplateId] = useState("")
  const [templatePreviewOpen, setTemplatePreviewOpen] = useState(false)
  const [loadingTemplates, setLoadingTemplates] = useState(false)
  const [sendingMessage, setSendingMessage] = useState(false)
  
  const [users, setUsers] = useState<any[]>([])
  const [assigning, setAssigning] = useState(false)
  const [callLogs, setCallLogs] = useState<any[]>([])
  const [loadingCallLogs, setLoadingCallLogs] = useState(false)
  const [recordingsOpen, setRecordingsOpen] = useState(false)
  const [selectedTranscriptCall, setSelectedTranscriptCall] = useState<any | null>(null)
  const [calling, setCalling] = useState(false)
  const [savingNotificationChannel, setSavingNotificationChannel] = useState<"email" | "whatsapp" | null>(null)
  const activityContainerRef = useRef<HTMLDivElement>(null)
  const [dismissedActivityKeys, setDismissedActivityKeys] = useState<Set<string>>(() => {
    try {
      const saved = localStorage.getItem(`dismissed_activities_${id}`)
      return saved ? new Set(JSON.parse(saved)) : new Set()
    } catch {
      return new Set()
    }
  })

  useEffect(() => {
    try {
      const saved = localStorage.getItem(`dismissed_activities_${id}`)
      setDismissedActivityKeys(saved ? new Set(JSON.parse(saved)) : new Set())
    } catch {
      setDismissedActivityKeys(new Set())
    }
  }, [id])

  const handleDeleteActivityItem = async (key: string) => {
    const result = await Swal.fire({
      title: "Delete Comment?",
      text: "Are you sure you want to delete this comment?",
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#ef4444",
      cancelButtonColor: "#6b7280",
      confirmButtonText: "Delete",
      cancelButtonText: "Cancel",
    })
    if (!result.isConfirmed) return

    setDismissedActivityKeys((current) => {
      const next = new Set(current)
      next.add(key)
      try {
        localStorage.setItem(`dismissed_activities_${id}`, JSON.stringify(Array.from(next)))
      } catch (e) {
        console.error(e)
      }
      return next
    })
    toast.success("Comment removed from view")
  }
  const canCallLeads = can(currentUser, "calls.manage")
  const canViewCalls = can(currentUser, "calls.view")
  const canChangeLeadStatus = can(currentUser, "leads.change_status")
  const canAssignLeads = can(currentUser, "leads.assign")
  const canAddLeadNotes = can(currentUser, "leads.add_note")
  const canManageLeadNotifications = can(currentUser, "leads.manage_notifications")
  const schedulesActivityReminder = leadType === "Company"
    && canChangeLeadStatus
    && REMINDER_STATUSES.has(selectedStatus)

  const backToLeadList = () => {
    if (leadType !== "Company") {
      void navigate({ to: "/leads/all" })
      return
    }
    const allowedKeys = [
      "status",
      "period",
      "startDate",
      "endDate",
      "month",
      "year",
      "focusLead",
      "listPage",
      "listSearch",
      "listCity",
    ]
    const preservedSearch = Object.fromEntries(
      allowedKeys
        .filter((key) => (
          (typeof returnSearch[key] === "string" && returnSearch[key] !== "")
          || typeof returnSearch[key] === "number"
        ))
        .map((key) => [key, returnSearch[key] as string | number]),
    )
    void navigate({ to: "/leads", search: preservedSearch, resetScroll: false })
  }

  const getAttachmentUrl = (url: string) => {
    if (!url) return ""
    try {
      const parsed = new URL(url)
      if (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") {
        return `${BACKEND_URL}${parsed.pathname}`
      }
      return url
    } catch {
      return `${BACKEND_URL}${url.startsWith("/") ? "" : "/"}${url}`
    }
  }

  const STATUSES = [
    { value: 'New', color: 'bg-blue-500' },
    { value: 'Demo Scheduled', color: 'bg-cyan-500' },
    { value: 'Demo follow-up', color: 'bg-violet-500' },
    { value: 'Interested', color: 'bg-emerald-500' },
    { value: 'Not Interested', color: 'bg-red-500' },
    { value: 'Follow Up', color: 'bg-yellow-500' },
    { value: 'Committed', color: 'bg-orange-500' },
    { value: 'Converted', label: 'Converted / Paid', color: 'bg-green-500' }
  ]

  useEffect(() => {
    fetchLead()
    if (canAssignLeads) fetchUsers()
  }, [id, leadType])

  const fetchLeadActivity = async () => {
    try {
      const response = await api.get(`/leads/unified/${leadType}/${id}/activity`)
      const activity = response.data.data || {}
      const statusHistory = activity.statusHistory || []
      const statusComments = activity.statusComments || statusHistory.filter((item: any) => Boolean(item.comment && item.comment.trim()))
      setLead((current: any) => current ? ({
        ...current,
        statusHistory,
        statusComments,
        messages: activity.messages || [],
        comments: activity.comments || [],
      }) : current)
    } catch (error) {
      console.error("Failed to fetch lead activity", error)
    }
  }

  const fetchFollowUpHistory = async (leadData: any) => {
    if (leadType !== "Company") return
    try {
      const response = await api.get(`/follow-ups/lead/${id}`)
      const activeFollowUp = response.data?.data?.active
      setFollowUpHistory(response.data?.data?.items || [])
      setFollowUpForm(followUpFormFromLead(activeFollowUp || leadData))
    } catch (error) {
      console.error("Failed to fetch follow-up history", error)
      setFollowUpForm(followUpFormFromLead(leadData))
    }
  }

  const fetchUsers = async () => {
    try {
      const res = await api.get('/leads/assignable-users')
      setUsers(res.data.data)
    } catch (err) {
      console.error("Failed to fetch users", err)
    }
  }

  const fetchLead = async () => {
    try {
      setLoading(true)
      const leadData = await queryClient.fetchQuery(leadSummaryQueryOptions(leadType, id))
      setLead(leadData)
      setSelectedStatus(leadData.leadStatus)
      setStatusDetails(statusDetailsForm(leadData.leadStatus, leadData.statusDetails))
      setFollowUpForm(followUpFormFromLead(leadData))
      setLoading(false)
      window.setTimeout(() => {
        void fetchLeadActivity()
        void fetchFollowUpHistory(leadData)
        if (canViewCalls) void fetchCallLogs()
      }, 0)
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to fetch lead details")
      backToLeadList()
    } finally {
      setLoading(false)
    }
  }

  const fetchCallLogs = async () => {
    try {
      setLoadingCallLogs(true)
      const res = await api.get(`/leads/unified/${leadType}/${id}/calls`)
      const calls = res.data.data || []
      setCallLogs(calls)
    } catch (err) {
      console.error("Failed to fetch call logs", err)
    } finally {
      setLoadingCallLogs(false)
    }
  }

  const openRecordings = () => {
    setRecordingsOpen(true)
    void fetchCallLogs()
  }

  const handleClickToCall = async () => {
    try {
      setCalling(true)
      await browserPhone.start(leadType, id, lead?.companyName || lead?.name || "Lead")
      fetchCallLogs()
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to start call")
    } finally {
      setCalling(false)
    }
  }

  const handleStatusChange = (newStatus: string) => {
    setSelectedStatus(newStatus)
    setStatusDetails(statusDetailsForm(newStatus, lead?.statusDetails))
    setFollowUpForm((current) => ({
      ...current,
      followUpRequired: REMINDER_STATUSES.has(newStatus),
      followUpType: newStatus === "Demo follow-up" || newStatus === "Demo Scheduled" ? "Demo" : current.followUpType,
    }))
  }

  const handleNotificationToggle = async (channel: "email" | "whatsapp") => {
    const field = channel === "email" ? "emailEnabled" : "whatsappEnabled"
    const currentlyEnabled = lead?.notificationPreferences?.[field] === true
    const enabled = !currentlyEnabled

    if (enabled) {
      const isEmail = channel === "email"
      const result = await Swal.fire({
        title: isEmail
          ? "Enable Automatic Email Notifications?"
          : "Enable Automatic WhatsApp Notifications?",
        text: isEmail
          ? "Would you like to enable automatic email notifications for this lead? Once enabled, an email will be sent to the lead whenever their status is updated. Enabling this option will not send an email immediately."
          : "Would you like to enable automatic WhatsApp notifications for this lead? Once enabled, a WhatsApp message will be sent to the lead whenever their status is updated. Enabling this option will not send a WhatsApp message immediately.",
        icon: "question",
        showCancelButton: true,
        confirmButtonColor: "#cb7c15",
        cancelButtonColor: "#64748b",
        confirmButtonText: isEmail ? "Yes, Enable Email" : "Yes, Enable WhatsApp",
        cancelButtonText: "Cancel",
      })
      if (!result.isConfirmed) return
    }

    try {
      setSavingNotificationChannel(channel)
      const response = await api.patch(`/leads/unified/${leadType}/${id}/notification-preferences`, {
        channel,
        enabled,
      })
      setLead((current: any) => ({
        ...current,
        notificationPreferences: response.data.data?.notificationPreferences || {
          ...current?.notificationPreferences,
          [field]: enabled,
        },
      }))
      toast.success(`${channel === "email" ? "Email" : "WhatsApp"} notifications ${enabled ? "enabled" : "disabled"}`)
    } catch (error: any) {
      toast.error(error.response?.data?.message || "Notification preference could not be updated")
    } finally {
      setSavingNotificationChannel(null)
    }
  }

  const openMessageComposer = async (channel: "email" | "whatsapp") => {
    try {
      setMessageChannel(channel)
      setSelectedTemplateId("")
      setTemplatePreviewOpen(false)
      setAvailableTemplates([])
      setLoadingTemplates(true)
      const response = await api.get("/template-access/available", {
        params: {
          type: channel === "email" ? "email_template" : "whatsapp_template",
        },
      })
      setAvailableTemplates(response.data.data || [])
    } catch (error: any) {
      toast.error(error.response?.data?.message || `Failed to load ${channel} templates`)
      setMessageChannel(null)
    } finally {
      setLoadingTemplates(false)
    }
  }

  const handleSendTemplate = async () => {
    if (!messageChannel || !selectedTemplateId) return
    try {
      setSendingMessage(true)
      await api.post(
        `/leads/unified/${leadType}/${id}/messages/${messageChannel}`,
        { templateId: selectedTemplateId },
      )
      toast.success(messageChannel === "email" ? "Email sent successfully" : "WhatsApp message sent successfully")
      setTemplatePreviewOpen(false)
      setMessageChannel(null)
      await fetchLead()
    } catch (error: any) {
      toast.error(error.response?.data?.message || "Message could not be sent")
      await fetchLead()
    } finally {
      setSendingMessage(false)
    }
  }

  const selectedMessageTemplate = availableTemplates.find(
    (template) => template.resourceId === selectedTemplateId,
  )
  const selectedEmailPreviewHtml = selectedMessageTemplate && messageChannel === "email"
    ? templateToHtml({
        htmlContent: selectedMessageTemplate.htmlContent || "",
        blocks: Array.isArray(selectedMessageTemplate.blocks) ? selectedMessageTemplate.blocks : [],
        preheader: selectedMessageTemplate.preheader || "",
      })
    : ""

  const handleSaveStatusDetails = async () => {
    const comment = statusDetails.note.trim()
    if (!comment) {
      toast.error("Please write comment")
      return
    }
    if (leadType === "Company" && selectedStatus === "Not Interested" && !statusDetails.reason) {
      toast.error("Select a reason")
      return
    }
    try {
      setSavingStatusDetails(true)
      const response = await api.put(`/leads/unified/${leadType}/${id}/status`, {
        status: selectedStatus,
        details: leadType === "Company"
          ? {
              ...statusDetails,
              ...(statusDetails.demoFollowUpDateTime
                ? { demoFollowUpDateTime: new Date(statusDetails.demoFollowUpDateTime).toISOString() }
                : {}),
            }
          : { note: comment },
        comment,
      })
      const savedAt = response.data.data?.statusDetails?.savedAt || new Date().toISOString()
      const savedDetails = response.data.data?.statusDetails || {
        status: selectedStatus,
        note: comment,
        savedBy: currentUser,
        savedAt,
      }
      const savedCommentEntry = {
        oldStatus: lead.leadStatus,
        newStatus: selectedStatus,
        entryType: lead.leadStatus === selectedStatus ? "details_saved" : "status_change",
        comment,
        details: savedDetails,
        changedBy: currentUser,
        changedAt: savedAt,
      }
      setLead((current: any) => ({
        ...current,
        leadStatus: selectedStatus,
        leadStatusChangedAt: response.data.data?.leadStatusChangedAt,
        statusDetails: response.data.data?.statusDetails,
        statusHistory: [savedCommentEntry, ...(current.statusHistory || [])],
        statusComments: [savedCommentEntry, ...(current.statusComments || [])],
      }))
      setStatusDetails({
        ...statusDetailsForm(selectedStatus, response.data.data?.statusDetails),
        note: "",
      })
      window.dispatchEvent(new CustomEvent("follow-up-reminders-refresh"))
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["paged", "/companies/paged"] }),
        queryClient.invalidateQueries({ queryKey: ["leads", "stats"] }),
        ...(selectedStatus === "Demo follow-up" || lead?.leadStatus === "Demo follow-up" ? [queryClient.invalidateQueries({ queryKey: ["dashboard", "metrics"] })] : []),
      ])
      toast.success(`${selectedStatus} details saved`)
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to save status details")
    } finally {
      setSavingStatusDetails(false)
    }
  }

  useEffect(() => {
    const refreshFollowUp = () => void fetchLead()
    window.addEventListener("follow-up-updated", refreshFollowUp)
    return () => window.removeEventListener("follow-up-updated", refreshFollowUp)
  }, [id, leadType])

  const handleAssignChange = async (userId: string) => {
    try {
      setAssigning(true)
      await api.put(`/leads/unified/${leadType}/${id}/assign`, { assignedTo: userId })
      await queryClient.invalidateQueries({ queryKey: ["paged", "/companies/paged"] })
      setLead({ ...lead, assignedTo: { _id: userId } }) // basic optimistic update
      fetchLead() // re-fetch to get populated name
      toast.success("Lead assigned successfully")
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to assign lead")
    } finally {
      setAssigning(false)
    }
  }

  const handleAddGeneralNote = async () => {
    const text = generalNote.trim()
    if (!text) {
      toast.error("Enter a note")
      return
    }
    try {
      setSavingGeneralNote(true)
      if (schedulesActivityReminder) {
        if (selectedStatus !== lead.leadStatus) {
          toast.error(`Save ${selectedStatus} status first`)
          return
        }
        if (!followUpForm.followUpDateTime) {
          toast.error("Select a follow-up date and time")
          return
        }
        setSavingFollowUp(true)
        const formData = new FormData()
        formData.append("followUpRequired", "true")
        formData.append("sourceStatus", selectedStatus)
        formData.append("message", text)
        formData.append("followUpDateTime", new Date(followUpForm.followUpDateTime).toISOString())
        formData.append("followUpType", followUpForm.followUpType)
        formData.append("followUpPriority", followUpForm.followUpPriority)
        formData.append("followUpReminder", followUpForm.followUpReminder)
        if (attachment) formData.append("attachment", attachment)
        const response = await api.post(`/follow-ups/lead/${id}`, formData, {
          headers: { "Content-Type": "multipart/form-data" },
        })
        const savedFollowUp = response.data.data?.followUp
        const schedule = response.data.data?.schedule
        setFollowUpHistory((current) => [
          { ...savedFollowUp, createdBy: currentUser },
          ...current.filter((item) => item._id !== savedFollowUp?._id),
        ])
        setLead((current: any) => ({
          ...current,
          followUpRequired: true,
          followUpDateTime: savedFollowUp?.followUpDateTime,
          followUpType: savedFollowUp?.type,
          followUpPriority: savedFollowUp?.priority,
          followUpReminder: savedFollowUp?.reminderBefore,
          statusDetails: schedule?.status === "Demo follow-up"
            ? { ...current.statusDetails, demoFollowUpDateTime: schedule.followUpDateTime, reminder: schedule.reminder }
            : schedule?.status === "Demo Scheduled"
              ? { ...current.statusDetails, demoDateTime: schedule.followUpDateTime, reminder: schedule.reminder }
              : current.statusDetails,
        }))
        if (schedule?.status === "Demo follow-up") {
          setStatusDetails((current) => ({
            ...current,
            demoFollowUpDateTime: dateTimeInputValue(new Date(schedule.followUpDateTime)),
            reminder: schedule.reminder,
          }))
        } else if (schedule?.status === "Demo Scheduled") {
          setStatusDetails((current) => ({
            ...current,
            demoDateTime: dateTimeInputValue(new Date(schedule.followUpDateTime)),
            reminder: schedule.reminder,
          }))
        }
        setFollowUpForm(followUpFormFromLead(savedFollowUp))
        setGeneralNote("")
        removeAttachment()
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["paged", "/companies/paged"] }),
          queryClient.invalidateQueries({ queryKey: ["leads", "stats"] }),
          queryClient.invalidateQueries({ queryKey: ["dashboard", "metrics"] }),
        ])
        window.dispatchEvent(new CustomEvent("follow-up-reminders-refresh"))
        toast.success("Follow-up and reminder saved successfully")
        return
      }
      const response = await api.post(`/leads/unified/${leadType}/${id}/comment`, { text })
      setLead((current: any) => ({
        ...current,
        comments: response.data.data?.comments || current?.comments || [],
      }))
      setGeneralNote("")
      toast.success("Note added successfully")
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to add note")
    } finally {
      setSavingGeneralNote(false)
      setSavingFollowUp(false)
    }
  }

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      if (file.size > 10 * 1024 * 1024) {
        toast.error("File size exceeds 10MB limit")
        return
      }
      setAttachment(file)
    }
  }

  const removeAttachment = () => {
    setAttachment(null)
  }

  const assignedUsers = Array.isArray(lead?.assignedTo)
    ? lead.assignedTo
    : lead?.assignedTo
      ? [lead.assignedTo]
      : []

  const assignedLabel = assignedUsers.length > 0
    ? assignedUsers.map((user: any) => user?.name || "Unknown").join(", ")
    : "-"

  const globalActivityItems = [
    ...followUpHistory.map((item) => ({
      ...item,
      activityType: "follow-up",
      text: item.message,
      createdAt: item.createdAt,
      createdBy: item.createdBy,
      status: item.sourceStatus || "Follow Up",
    })),
    ...(lead?.statusHistory || []).map((item: any) => ({
      ...item,
      activityType: "status-change",
      text: item.comment || (item.entryType === "status_change" && item.oldStatus && item.oldStatus !== item.newStatus ? `Status changed to ${item.newStatus}` : ""),
      createdAt: item.changedAt || item.createdAt,
      createdBy: item.changedBy || item.createdBy,
      status: item.newStatus,
    })),
    ...(lead?.comments || []).map((item: any) => ({
      ...item,
      activityType: "general-note",
    })),
    ...(lead?.messages || []).map((item: any) => ({
      ...item,
      activityType: "lead-message",
      text: item.body || item.preview || item.subject,
      createdAt: item.createdAt,
      createdBy: item.createdBy,
      status: item.channel === "whatsapp" ? "WhatsApp" : "Email",
    })),
  ]
    .filter((item: any) => {
      if (!item.text?.trim()) return false
      const key = item._id ? String(item._id) : `${item.createdAt || item.changedAt}-${item.text}`
      return !dismissedActivityKeys.has(key)
    })
    .sort((left: any, right: any) => new Date(left.createdAt).getTime() - new Date(right.createdAt).getTime())
  const selectedStatusComments = (lead?.statusComments || [])
    .filter((item: any) => {
      const matchStatus = (item.newStatus === selectedStatus || item.status === selectedStatus) && item.comment?.trim()
      if (!matchStatus) return false
      const key = item._id ? String(item._id) : (item.changedAt || item.createdAt) + '-' + item.comment
      return !dismissedActivityKeys.has(key)
    })
  const hasSavedStatusDetails = lead?.statusDetails?.status === selectedStatus
    && Boolean(lead.statusDetails.savedAt)

  useEffect(() => {
    const container = activityContainerRef.current
    if (container) container.scrollTop = container.scrollHeight
  }, [globalActivityItems.length])

  if (loading) {
    return (
      <div className="flex h-[400px] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    )
  }

  if (!lead) return null

  const name = leadType === 'Company' ? lead.companyName : lead.name

  return (
    <div className="flex flex-col gap-5 pb-8 text-sm">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
        <Button variant="ghost" size="icon" onClick={backToLeadList}>
          <ArrowLeft className="h-5 w-5" />
        </Button>
          <button
            type="button"
            className="truncate text-left text-2xl font-bold tracking-tight text-primary hover:underline"
            onClick={() => setModalOpen(true)}
          >
            {name}
          </button>
        </div>
        <div className="flex items-center gap-2 pl-12 sm:pl-0">
          {can(currentUser, "email.send.lead") && can(currentUser, "email.templates.use") && (
            <Button size="sm" variant="outline" onClick={() => openMessageComposer("email")}>
              <Mail className="mr-2 h-4 w-4" />
              Email
            </Button>
          )}
          {can(currentUser, "whatsapp.send.lead") && can(currentUser, "whatsapp.templates.use") && (
            <Button size="sm" variant="outline" onClick={() => openMessageComposer("whatsapp")}>
              <MessageSquare className="mr-2 h-4 w-4" />
              WhatsApp
            </Button>
          )}
        </div>
      </div>

      {leadType === "Company" && (
        <Card className="overflow-hidden border-muted/60 shadow-sm">
          <CardContent className="grid gap-0 p-0 md:grid-cols-3">
            <section className="space-y-2.5 p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Company</p>
              <DetailItem label="Business Type" value={lead.businessType} />
              <DetailItem label="Products / Services" value={lead.products} />
              <DetailItem label="Location" value={[lead.city, lead.state, lead.country].filter(Boolean).join(", ")} />
              {lead.website1 && (
                <a
                  className="block truncate text-sm font-medium text-primary hover:underline"
                  href={lead.website1.startsWith("http") ? lead.website1 : `https://${lead.website1}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  {lead.website1}
                </a>
              )}
            </section>
            <section className="space-y-2.5 border-y p-4 md:border-x md:border-y-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Primary Contact</p>
              <DetailItem label="Name" value={lead.customerName} />
              <DetailItem label="Designation" value={lead.customerDesignation} />
              <DetailItem label="Phone" value={lead.mobileNo || lead.phoneNo} />
              <DetailItem label="Email" value={lead.email1} />
            </section>
            <section className="space-y-2.5 p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Sales Context</p>
              <DetailItem label="Status" value={lead.leadStatus === "Converted" ? "Converted / Paid" : lead.leadStatus} />
              <DetailItem label="Assigned To" value={assignedLabel} />
              <DetailItem label="Lead Source" value={lead.leadSource} />
              <DetailItem
                label="Next Follow-up"
                value={lead.leadStatus === "Demo follow-up"
                  ? (lead.statusDetails?.demoFollowUpDateTime ? new Date(lead.statusDetails.demoFollowUpDateTime).toLocaleString([], { hour12: true }) : "Not scheduled")
                  : lead.followUpDateTime || lead.scheduledDateTime || lead.followTypeDate
                  ? new Date(lead.followUpDateTime || lead.scheduledDateTime || lead.followTypeDate).toLocaleString()
                  : "—"}
              />
            </section>
          </CardContent>
        </Card>
      )}

      <div className="block">
        {/* Unified lead workflow */}
        <div className="w-full">
          <Card className="shadow-sm border-muted/60">
            <CardHeader className="mb-3 border-b bg-muted/10 py-3">
              <CardTitle className="text-xs uppercase tracking-wider text-muted-foreground">Actions</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-5 p-4 text-sm md:p-5">
              <div className="flex flex-wrap items-center gap-3">
                {canCallLeads && (
                  <Button className="w-fit gap-2 px-5" onClick={handleClickToCall} disabled={calling}>
                    {calling ? <Loader2 className="h-4 w-4 animate-spin" /> : <Phone className="h-4 w-4" />}
                    Click to Call
                  </Button>
                )}
                {canManageLeadNotifications && (
                  <>
                    <NotificationToggle
                      label="Email"
                      enabled={lead?.notificationPreferences?.emailEnabled === true}
                      disabled={savingNotificationChannel !== null}
                      loading={savingNotificationChannel === "email"}
                      onClick={() => handleNotificationToggle("email")}
                    />
                    <NotificationToggle
                      label="WhatsApp"
                      enabled={lead?.notificationPreferences?.whatsappEnabled === true}
                      disabled={savingNotificationChannel !== null}
                      loading={savingNotificationChannel === "whatsapp"}
                      onClick={() => handleNotificationToggle("whatsapp")}
                    />
                  </>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <span className="text-muted-foreground block text-xs font-semibold uppercase">Lead Status</span>
                <Select
                  value={selectedStatus}
                  onValueChange={handleStatusChange}
                  disabled={!canChangeLeadStatus || savingStatusDetails || savingFollowUp}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Select Status" />
                  </SelectTrigger>
                  <SelectContent>
                    {STATUSES.map(s => (
                      <SelectItem key={s.value} value={s.value}>
                        <div className="flex items-center gap-2">
                          <div className={`h-2 w-2 rounded-full ${s.color}`} />
                          {s.label || s.value}
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="text-muted-foreground block text-xs font-semibold uppercase">Assigned To</span>
                <Select value="" onValueChange={handleAssignChange} disabled={!canAssignLeads || assigning}>
                  <SelectTrigger className="w-full">
                    {assigning ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                    <SelectValue placeholder={assignedLabel === "-" ? "Assign a user..." : `Assigned: ${assignedLabel}`} />
                  </SelectTrigger>
                  <SelectContent>
                    {users.filter(u => u._id !== currentUser?._id).map(u => (
                      <SelectItem key={u._id} value={u._id}>
                        {u.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              </div>

              {canChangeLeadStatus && (leadType === "Company" || selectedStatus === "Demo follow-up") && (
                <StatusDetailsPanel
                  status={selectedStatus}
                  details={statusDetails}
                  setDetails={setStatusDetails}
                  saving={savingStatusDetails}
                  isSaved={hasSavedStatusDetails}
                  savedComments={selectedStatusComments}
                  onSave={handleSaveStatusDetails}
                  onDeleteComment={handleDeleteActivityItem}
                />
              )}
              {canChangeLeadStatus && leadType !== "Company" && selectedStatus !== "Demo follow-up" && (
                <SimpleStatusNotePanel
                  status={selectedStatus}
                  note={statusDetails.note}
                  onNoteChange={(note) => setStatusDetails((current) => ({ ...current, note }))}
                  saving={savingStatusDetails}
                  isSaved={hasSavedStatusDetails}
                  savedComments={selectedStatusComments}
                  onSave={handleSaveStatusDetails}
                  onDeleteComment={handleDeleteActivityItem}
                />
              )}
            </CardContent>
          </Card>

        </div>
      </div>

      <Card className="border-muted/60 shadow-sm">
        <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0 border-b bg-muted/10 py-3">
          <CardTitle className="flex items-center gap-2 text-sm">
            <MessageSquare className="h-4 w-4 text-primary" />
            Lead Activity & Notes
          </CardTitle>
          {canViewCalls && (
            <Button type="button" variant="outline" size="sm" onClick={openRecordings}>
              <Headphones className="mr-2 h-4 w-4" />
              Listen Recordings
            </Button>
          )}
        </CardHeader>
        <CardContent className="p-0">
          <div ref={activityContainerRef} className="h-[420px] overflow-y-auto bg-muted/20 p-4 md:p-5">
            {globalActivityItems.length === 0 ? (
              <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
                <MessageSquare className="h-5 w-5 opacity-60" />
                No notes added yet.
              </div>
            ) : (
              <div className="space-y-3">
                {globalActivityItems.map((item: any, index: number) => {
                  const authorId = item.createdBy?._id || item.createdBy || item.changedBy?._id || item.changedBy
                  const author = authorId === currentUser?._id ? "You" : item.createdBy?.name || item.changedBy?.name || "User"
                  const isOwnNote = authorId === currentUser?._id
                  const itemKey = item._id ? String(item._id) : `${item.createdAt || item.changedAt}-${item.text}`
                  return (
                    <div key={`${itemKey}-${index}`} className={`flex ${isOwnNote ? "justify-end" : "justify-start"}`}>
                      <div className={`relative max-w-[88%] rounded-2xl border px-4 py-3 shadow-sm sm:max-w-[75%] ${isOwnNote ? "rounded-br-md border-primary/20 bg-primary/10" : "rounded-bl-md bg-background"}`}>
                        <div className="flex items-center justify-between gap-4">
                          <div className="flex flex-wrap items-center gap-2">
                            {item.activityType !== "general-note" && (
                              <Badge variant="outline" className="bg-background/70">{item.status}</Badge>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteActivityItem(itemKey)}
                            className="rounded p-1 text-muted-foreground/60 transition-colors hover:bg-muted hover:text-destructive"
                            title="Delete comment from view"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <div className="mt-2 text-sm">
                          <p className="whitespace-pre-wrap break-words leading-relaxed">{item.text}</p>
                          {item.activityType === "status-change" && (
                            <p className="mt-1.5 text-[11px] text-muted-foreground">
                              {item.oldStatus || "Blank"} → {item.newStatus}
                            </p>
                          )}
                          {item.activityType === "follow-up" && (
                            <div className="mt-2 flex flex-wrap gap-2 text-xs text-muted-foreground">
                              {item.type && <span>{item.type}</span>}
                              {item.priority && <span>• {item.priority} priority</span>}
                              {item.followUpDateTime && <span>• Due {new Date(item.followUpDateTime).toLocaleString()}</span>}
                            </div>
                          )}
                          {item.activityType === "lead-message" && (
                            <div className="mt-2 flex flex-wrap gap-2 text-xs text-muted-foreground">
                              <span>To {item.recipient}</span>
                              {item.subject && <span>• {item.subject}</span>}
                              {item.providerMessageId && <span>• Provider ID {item.providerMessageId}</span>}
                              {item.error && <span className="text-destructive">• {item.error}</span>}
                            </div>
                          )}
                          {item.attachment && (
                            <div className="mt-3 w-fit overflow-hidden rounded-md border">
                              {item.attachment.fileType === "video" ? (
                                <video src={getAttachmentUrl(item.attachment.url)} controls className="max-h-48 max-w-full bg-black object-contain" />
                              ) : (
                                <img src={getAttachmentUrl(item.attachment.url)} alt="Activity attachment" className="max-h-48 max-w-full object-contain" />
                              )}
                            </div>
                          )}
                          {item.call && (
                            <div className="mt-3 space-y-2 border-t pt-2 border-muted/30">
                              <p className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                                <Phone className="h-3 w-3" /> Call Recording & Transcript
                              </p>
                              {item.call.recordingUrl ? (
                                <audio
                                  src={getAttachmentUrl(item.call.recordingUrl)}
                                  controls
                                  preload="none"
                                  className="h-8 w-full max-w-[280px]"
                                />
                              ) : (
                                <span className="text-xs text-muted-foreground italic">
                                  {item.call.recordingStatus === "failed" ? "Recording unavailable" : "Recording processing..."}
                                </span>
                              )}
                              <div className="flex items-center gap-2 mt-1">
                                {item.call.transcriptionStatus && (
                                  <Badge variant="outline" className="text-[10px] capitalize bg-background/50">
                                    Transcript: {item.call.transcriptionStatus}
                                  </Badge>
                                )}
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  className="h-7 text-xs px-2 hover:bg-muted"
                                  onClick={() => setSelectedTranscriptCall(item.call)}
                                >
                                  <FileText className="mr-1.5 h-3.5 w-3.5" />
                                  View Transcript
                                </Button>
                              </div>
                            </div>
                          )}
                        </div>
                        <p className={`mt-2 text-[10px] text-muted-foreground ${isOwnNote ? "text-right" : "text-left"}`}>
                          {author} • {new Date(item.createdAt).toLocaleString()}
                        </p>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
          {canAddLeadNotes && (
          <div className="space-y-3 border-t bg-background p-3">
            {schedulesActivityReminder && (
              <div className="grid gap-3 rounded-xl border bg-muted/20 p-3 md:grid-cols-2 lg:grid-cols-4">
                <Field label={`${selectedStatus === "Demo Scheduled" ? "Demo" : "Follow-up"} Date & Time`}>
                  <Input
                    type="datetime-local"
                    step={60}
                    min={dateTimeInputValue(new Date())}
                    value={followUpForm.followUpDateTime}
                    onChange={(event) => setFollowUpForm((current) => ({ ...current, followUpDateTime: event.target.value }))}
                    disabled={savingGeneralNote}
                  />
                </Field>
                <Field label="Follow-up Type">
                  <Select
                    value={followUpForm.followUpType}
                    onValueChange={(value) => setFollowUpForm((current) => ({ ...current, followUpType: value }))}
                    disabled={savingGeneralNote}
                  >
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {FOLLOW_UP_TYPES.map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Priority">
                  <Select
                    value={followUpForm.followUpPriority}
                    onValueChange={(value) => setFollowUpForm((current) => ({ ...current, followUpPriority: value }))}
                    disabled={savingGeneralNote}
                  >
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {FOLLOW_UP_PRIORITIES.map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Reminder">
                  <Select
                    value={followUpForm.followUpReminder}
                    onValueChange={(value) => setFollowUpForm((current) => ({ ...current, followUpReminder: value }))}
                    disabled={savingGeneralNote}
                  >
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {FOLLOW_UP_REMINDERS.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </Field>
              </div>
            )}
            <div className="flex items-end gap-2">
              <div className="relative min-w-0 flex-1">
                <Textarea
                  value={generalNote}
                  onChange={(event) => setGeneralNote(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.shiftKey) {
                      event.preventDefault()
                      if (generalNote.trim() && !savingGeneralNote) void handleAddGeneralNote()
                    }
                  }}
                  placeholder={schedulesActivityReminder ? "Type the follow-up note..." : "Type a note..."}
                  maxLength={4000}
                  rows={3}
                  className="max-h-40 min-h-24 resize-y rounded-2xl pr-12"
                  disabled={savingGeneralNote}
                />
                {schedulesActivityReminder && (
                  <>
                    <input id="activity-follow-up-file" type="file" className="hidden" accept="image/*,video/*" onChange={handleFileSelect} />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="absolute bottom-2 right-2 h-8 w-8 text-muted-foreground"
                      onClick={() => document.getElementById("activity-follow-up-file")?.click()}
                      disabled={savingGeneralNote}
                      aria-label="Attach a file"
                    >
                      <Paperclip className="h-4 w-4" />
                    </Button>
                  </>
                )}
              </div>
              <Button
                size="icon"
                className="h-11 w-11 shrink-0 rounded-full"
                onClick={handleAddGeneralNote}
                disabled={savingGeneralNote || !generalNote.trim()}
                aria-label="Add note"
              >
                {savingGeneralNote ? <Loader2 className="h-4 w-4 animate-spin" /> : <MessageSquare className="h-4 w-4" />}
              </Button>
            </div>
            {attachment && schedulesActivityReminder && (
              <div className="flex items-center justify-between gap-3 rounded-md border bg-muted/30 px-3 py-2">
                <span className="min-w-0 truncate text-xs">{attachment.name}</span>
                <Button type="button" variant="ghost" size="icon" className="h-6 w-6" onClick={removeAttachment}>
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>
            )}
          </div>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={recordingsOpen}
        onOpenChange={(open) => {
          setRecordingsOpen(open)
          if (!open) setSelectedTranscriptCall(null)
        }}
      >
        <DialogContent className="flex max-h-[90vh] flex-col overflow-hidden p-0 sm:max-w-6xl">
          <DialogHeader className="border-b px-6 py-5">
            <DialogTitle className="flex items-center gap-2 text-xl">
              <Headphones className="h-5 w-5 text-primary" />
              All Lead Recordings
            </DialogTitle>
            <DialogDescription>
              Listen to every recorded call for this lead and open its complete transcript.
            </DialogDescription>
          </DialogHeader>

          <div className="overflow-auto px-6 pb-6">
            <div className="overflow-x-auto rounded-md border">
              <Table>
                <TableHeader className="bg-muted/50">
                  <TableRow>
                    <TableHead className="min-w-[170px]">Date & Time</TableHead>
                    <TableHead className="min-w-[130px]">Called By</TableHead>
                    <TableHead className="min-w-[145px]">From Number</TableHead>
                    <TableHead>Duration</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="min-w-[300px]">Recording</TableHead>
                    <TableHead className="min-w-[150px] text-right">Transcript</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loadingCallLogs ? (
                    <TableRow>
                      <TableCell colSpan={7} className="h-40 text-center">
                        <Loader2 className="mx-auto h-7 w-7 animate-spin text-primary" />
                      </TableCell>
                    </TableRow>
                  ) : callLogs.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="h-40 text-center text-muted-foreground">
                        No call recordings are available for this lead.
                      </TableCell>
                    </TableRow>
                  ) : (
                    callLogs.map((call) => (
                      <TableRow key={call._id}>
                        <TableCell>{new Date(call.callDatetime || call.createdAt).toLocaleString()}</TableCell>
                        <TableCell className="font-medium">{call.calledBy?.name || "User"}</TableCell>
                        <TableCell className="font-medium">{call.fromNumber || "—"}</TableCell>
                        <TableCell>{formatCallDuration(call.durationSeconds || 0)}</TableCell>
                        <TableCell>
                          <Badge variant={call.status === "completed" ? "default" : call.status === "failed" ? "destructive" : "secondary"} className="capitalize">
                            {call.status}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          {call.recordingUrl ? (
                            <audio src={getAttachmentUrl(call.recordingUrl)} controls preload="none" className="h-10 w-full min-w-[280px]" />
                          ) : (
                            <span className="text-sm text-muted-foreground">
                              {call.recordingStatus === "failed" ? "Recording unavailable" : "Recording processing"}
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex flex-col items-end gap-2">
                            <Badge variant="outline" className="capitalize">
                              {call.transcriptionStatus || "pending"}
                            </Badge>
                            <Button type="button" variant="outline" size="sm" onClick={() => setSelectedTranscriptCall(call)}>
                              <FileText className="mr-2 h-4 w-4" />
                              View Transcript
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(selectedTranscriptCall)} onOpenChange={(open) => !open && setSelectedTranscriptCall(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5 text-primary" />
              Call Transcript
            </DialogTitle>
            <DialogDescription>
              {selectedTranscriptCall
                ? `${new Date(selectedTranscriptCall.callDatetime || selectedTranscriptCall.createdAt).toLocaleString()} · ${selectedTranscriptCall.calledBy?.name || "User"} · ${formatCallDuration(selectedTranscriptCall.durationSeconds || 0)}`
                : "Complete call conversation"}
            </DialogDescription>
          </DialogHeader>

          {selectedTranscriptCall && (
            hasUsableTranscript(selectedTranscriptCall.transcriptText) ? (
              <div className="whitespace-pre-wrap rounded-lg bg-muted/40 p-5 text-sm leading-7">
                {selectedTranscriptCall.transcriptText}
              </div>
            ) : selectedTranscriptCall.transcriptionStatus === "failed" ? (
              <div className="rounded-md border border-dashed p-8 text-center text-sm text-muted-foreground">
                Transcription failed: {selectedTranscriptCall.transcriptionError || "The recording could not be transcribed."}
              </div>
            ) : (
              <div className="rounded-md border border-dashed p-8 text-center text-sm text-muted-foreground">
                {selectedTranscriptCall.recordingStatus === "ready"
                  ? "Sellerslogin is generating the transcript. Please check again shortly."
                  : "Transcript will be generated after the recording is ready."}
              </div>
            )
          )}
        </DialogContent>
      </Dialog>

      {canViewCalls && (
      <Card className="mt-4 border-muted/60 shadow-sm">
        <CardHeader className="border-b bg-muted/10 py-3">
          <CardTitle className="flex items-center gap-2 text-sm">
            <Phone className="h-4 w-4 text-primary" />
            Call History
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Called By</TableHead>
                  <TableHead>From Number</TableHead>
                  <TableHead>Date & Time</TableHead>
                  <TableHead>Duration</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Score</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {callLogs.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="h-32 text-center text-muted-foreground">
                      No calls logged yet.
                    </TableCell>
                  </TableRow>
                ) : (
                  callLogs.map((call) => (
                    <TableRow key={call._id}>
                      <TableCell className="font-medium">{call.calledBy?.name || "User"}</TableCell>
                      <TableCell className="font-medium">{call.fromNumber || "—"}</TableCell>
                      <TableCell>{new Date(call.callDatetime || call.createdAt).toLocaleString()}</TableCell>
                      <TableCell>{call.durationSeconds || 0}s</TableCell>
                      <TableCell>
                        <Badge variant={call.status === "completed" ? "default" : call.status === "failed" ? "destructive" : "secondary"}>
                          {call.status}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">{call.aiQualityScore || "-"}/10</Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => navigate({ to: `/calls/${call._id}` })}
                        >
                          Show Detail
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
      )}

      <Dialog
        open={Boolean(messageChannel)}
        onOpenChange={(open) => {
          if (!open) {
            setTemplatePreviewOpen(false)
            setMessageChannel(null)
          }
        }}
      >
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>
              Send {messageChannel === "email" ? "Email" : "WhatsApp"} Template
            </DialogTitle>
            <DialogDescription>
              Only active, approved templates shared with your role, team, or user account are shown.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-5 py-3">
            <div className="rounded-xl border bg-muted/30 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Recipient</p>
              <p className="mt-1 font-medium">{lead.customerName || lead.name || lead.companyName}</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {messageChannel === "email"
                  ? lead.email1 || lead.email || "No email address"
                  : lead.mobileNo || lead.phoneNo || lead.phone || "No phone number"}
              </p>
            </div>

            <div className="grid gap-2">
              <div className="flex min-h-9 items-center justify-between gap-3">
                <label className="text-sm font-medium">Approved Template</label>
                {selectedTemplateId ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setTemplatePreviewOpen(true)}
                  >
                    <Eye className="mr-2 h-4 w-4" />
                    Preview
                  </Button>
                ) : null}
              </div>
              {loadingTemplates ? (
                <div className="flex h-20 items-center justify-center rounded-xl border">
                  <Loader2 className="h-6 w-6 animate-spin text-primary" />
                </div>
              ) : availableTemplates.length === 0 ? (
                <div className="rounded-xl border border-dashed p-5 text-center text-sm text-muted-foreground">
                  No shared templates are available. Ask an admin to share a template from Administration → Template Access.
                </div>
              ) : (
                <Select value={selectedTemplateId} onValueChange={setSelectedTemplateId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select a template" />
                  </SelectTrigger>
                  <SelectContent>
                    {availableTemplates.map((template) => (
                      <SelectItem key={template.resourceId} value={template.resourceId}>
                        {template.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>

            {selectedTemplateId && (
              <div className="rounded-xl border p-4 text-sm">
                <p className="font-medium">
                  {selectedMessageTemplate?.name}
                </p>
                <p className="mt-1 text-muted-foreground">
                  {selectedMessageTemplate?.subject
                    || selectedMessageTemplate?.category
                    || "Template variables will be filled using this lead's contact details."}
                </p>
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setMessageChannel(null)}>Cancel</Button>
            <Button onClick={handleSendTemplate} disabled={!selectedTemplateId || sendingMessage || loadingTemplates}>
              {sendingMessage && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Send {messageChannel === "email" ? "Email" : "WhatsApp"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={templatePreviewOpen} onOpenChange={setTemplatePreviewOpen}>
        <DialogContent className="max-h-[90vh] max-w-4xl">
          <DialogHeader>
            <DialogTitle>{selectedMessageTemplate?.name || "Template Preview"}</DialogTitle>
            <DialogDescription>
              {messageChannel === "email"
                ? selectedMessageTemplate?.subject || "Read-only preview of the selected email template."
                : `${selectedMessageTemplate?.category || "WhatsApp"} · ${selectedMessageTemplate?.language || "Default language"}`}
            </DialogDescription>
          </DialogHeader>
          {messageChannel === "email" ? (
            <div className="h-[65vh] overflow-auto rounded-xl border bg-muted p-4">
              <iframe
                title={`${selectedMessageTemplate?.name || "Email template"} preview`}
                srcDoc={selectedEmailPreviewHtml}
                sandbox=""
                className="mx-auto min-h-full w-full max-w-2xl rounded-lg border-0 bg-white shadow-sm"
              />
            </div>
          ) : (
            <div className="max-h-[70vh] overflow-auto rounded-xl border bg-muted/40 p-4">
              <PhonePreview
                headerType={selectedMessageTemplate?.headerType || undefined}
                headerText={selectedMessageTemplate?.headerText || ""}
                headerImage={selectedMessageTemplate?.previewUrl || selectedMessageTemplate?.headerImageUrl || ""}
                body={selectedMessageTemplate?.content || ""}
                footer={selectedMessageTemplate?.footer || ""}
                buttons={Array.isArray(selectedMessageTemplate?.buttons) ? selectedMessageTemplate.buttons : []}
              />
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-xl">
              {lead?.companyName || lead?.name}
            </DialogTitle>
            <DialogDescription>
              {lead ? `${lead.type || (lead.companyName ? 'Company' : 'Customer')} Profile` : ""}
            </DialogDescription>
          </DialogHeader>
          
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-y-4 gap-x-6 text-sm mt-4">
            {lead?.companyName && (
              <>
                <DetailItem label="Primary Contact Name" value={lead.customerName} />
                <DetailItem label="Designation" value={lead.customerDesignation} />
                <DetailItem label="Mobile No" value={lead.mobileNo} />
                <DetailItem label="Phone No" value={lead.phoneNo} />
                <DetailItem label="Email 1" value={lead.email1} />
                <DetailItem label="Email 2" value={lead.email2} />
                <DetailItem label="Products" value={lead.products} />
                <DetailItem label="Business Type" value={lead.businessType} />
                <DetailItem label="Website 1" value={lead.website1} />
                <DetailItem label="Website 2" value={lead.website2} />
                <DetailItem label="Address 1" value={lead.address1} />
                <DetailItem label="Address 2" value={lead.address2} />
                <DetailItem label="City" value={lead.city} />
                <DetailItem label="State" value={lead.state} />
                <DetailItem label="Country" value={lead.country} />
              </>
            )}
            {!lead?.companyName && (
              <>
                <DetailItem label="Name" value={lead?.name} />
                <DetailItem label="Email" value={lead?.email} />
                <DetailItem label="Phone" value={lead?.phone} />
                <DetailItem label="Company" value={lead?.company} />
                <DetailItem label="Address" value={lead?.address} />
                <DetailItem label="Total Spend" value={`$${lead?.totalSpend || 0}`} />
              </>
            )}
            <div className="col-span-full border-t pt-4 mt-2">
              <DetailItem label="Lead Source" value={lead?.leadSource} />
              <DetailItem label="Status" value={lead?.leadStatus === "Converted" ? "Converted / Paid" : lead?.leadStatus} />
              <DetailItem label="Created By" value={lead?.createdBy?.name || 'System'} />
              <DetailItem label="Assigned To" value={assignedLabel} />
              <DetailItem label="Date Added" value={lead ? new Date(lead.createdAt).toLocaleDateString() : '-'} />
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function SimpleStatusNotePanel({
  status,
  note,
  onNoteChange,
  saving,
  isSaved,
  savedComments,
  onSave,
  onDeleteComment,
}: {
  status: string
  note: string
  onNoteChange: (note: string) => void
  saving: boolean
  isSaved: boolean
  savedComments: any[]
  onSave: () => void
  onDeleteComment?: (key: string) => void
}) {
  return (
    <div className="space-y-4 border-t pt-5">
      <div>
        <p className="text-sm font-semibold">{status} Details</p>
        <p className="text-xs text-muted-foreground">Add a comment before saving this lead status.</p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Field label={`${status} Note`}>
          <Textarea
            value={note}
            onChange={(event) => onNoteChange(event.target.value)}
            placeholder="Add relevant details..."
            className="min-h-[180px] resize-y"
            disabled={saving}
          />
        </Field>
        <SavedStatusComments comments={savedComments} onDelete={onDeleteComment} />
      </div>
      <div className="flex justify-end">
        <Button className="w-fit px-5" onClick={onSave} disabled={saving}>
          {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {isSaved ? "Update" : "Save"} {status}
        </Button>
      </div>
    </div>
  )
}

function StatusDetailsPanel({
  status,
  details,
  setDetails,
  saving,
  isSaved,
  savedComments,
  onSave,
  onDeleteComment,
}: {
  status: string
  details: StatusDetailsForm
  setDetails: Dispatch<SetStateAction<StatusDetailsForm>>
  saving: boolean
  isSaved: boolean
  savedComments: any[]
  onSave: () => void
  onDeleteComment?: (key: string) => void
}) {
  const update = (field: keyof StatusDetailsForm, value: string) => {
    setDetails((current) => ({ ...current, [field]: value }))
  }
  const titles: Record<string, string> = {
    New: "New Lead Details",
    "Demo Scheduled": "Demo Schedule",
    Interested: "Interest Details",
    "Not Interested": "Closure Details",
    Committed: "Commitment Details",
    Converted: "Conversion / Payment Details",
  }

  if (status === "Demo follow-up") {
    return (
      <div className="space-y-4 border-t pt-5">
        <div className="grid items-start gap-4 md:grid-cols-2">
          <div className="space-y-4">
            <div>
              <p className="text-sm font-semibold">Demo follow-up Details</p>
              <p className="text-xs text-muted-foreground">Save the information relevant to the selected lead status.</p>
            </div>
            <Field label="Demo follow-up Note">
              <Textarea
                value={details.note}
                onChange={(event) => update("note", event.target.value)}
                placeholder="Add relevant details..."
                className="min-h-[96px] resize-y"
                disabled={saving}
              />
            </Field>
            <div className="flex justify-end">
              <Button className="w-fit px-5" onClick={onSave} disabled={saving}>
                {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {isSaved ? "Update" : "Save"} {status}
              </Button>
            </div>
          </div>
          <SavedStatusComments comments={savedComments} tall onDelete={onDeleteComment} />
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4 border-t pt-5">
      <div>
        <p className="text-sm font-semibold">{titles[status] || `${status} Details`}</p>
        <p className="text-xs text-muted-foreground">Save the information relevant to the selected lead status.</p>
      </div>

      {status === "Demo Scheduled" && (
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Demo Mode">
            <Select value={details.demoMode} onValueChange={(value) => update("demoMode", value)} disabled={saving}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="Online">Online</SelectItem>
                <SelectItem value="On-site">On-site</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          {details.demoMode === "Online" ? (
            <Field label="Meeting Link">
              <Input value={details.meetingLink} onChange={(event) => update("meetingLink", event.target.value)} placeholder="https://..." disabled={saving} />
            </Field>
          ) : (
            <Field label="Location">
              <Input value={details.location} onChange={(event) => update("location", event.target.value)} placeholder="Meeting location" disabled={saving} />
            </Field>
          )}
        </div>
      )}

      {status === "Interested" && (
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Interested Product / Service">
            <Input value={details.productService} onChange={(event) => update("productService", event.target.value)} disabled={saving} />
          </Field>
          <Field label="Expected Decision Date">
            <Input type="date" value={details.expectedDecisionDate} onChange={(event) => update("expectedDecisionDate", event.target.value)} disabled={saving} />
          </Field>
        </div>
      )}

      {status === "Not Interested" && (
        <Field label="Reason">
          <Select value={details.reason} onValueChange={(value) => update("reason", value)} disabled={saving}>
            <SelectTrigger><SelectValue placeholder="Select reason" /></SelectTrigger>
            <SelectContent>
              {["No requirement", "Budget issue", "Not reachable", "Chose competitor", "Duplicate", "Other"].map((reason) => (
                <SelectItem key={reason} value={reason}>{reason}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      )}

      {status === "Committed" && (
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Committed Product / Service">
            <Input value={details.committedProductService} onChange={(event) => update("committedProductService", event.target.value)} disabled={saving} />
          </Field>
          <Field label="Deal Value">
            <Input type="number" min="0" value={details.dealValue} onChange={(event) => update("dealValue", event.target.value)} disabled={saving} />
          </Field>
          <Field label="Expected Completion Date">
            <Input type="date" value={details.expectedCompletionDate} onChange={(event) => update("expectedCompletionDate", event.target.value)} disabled={saving} />
          </Field>
        </div>
      )}

      {status === "Converted" && (
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Product / Service">
            <Input value={details.productService} onChange={(event) => update("productService", event.target.value)} disabled={saving} />
          </Field>
          <Field label="Final Deal Value">
            <Input type="number" min="0" value={details.finalDealValue} onChange={(event) => update("finalDealValue", event.target.value)} disabled={saving} />
          </Field>
          <Field label="Conversion Date">
            <Input type="date" value={details.convertedAt} onChange={(event) => update("convertedAt", event.target.value)} disabled={saving} />
          </Field>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <Field label={status === "New" ? "Initial Note" : `${status} Note`}>
          <Textarea
            value={details.note}
            onChange={(event) => update("note", event.target.value)}
            placeholder="Add relevant details..."
            className="min-h-[180px] resize-y"
            disabled={saving}
          />
        </Field>
        <SavedStatusComments comments={savedComments} onDelete={onDeleteComment} />
      </div>

      <div className="flex justify-end">
        <Button className="w-fit px-5" onClick={onSave} disabled={saving}>
          {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {isSaved ? "Update" : "Save"} {status}
        </Button>
      </div>
    </div>
  )
}

function SavedStatusComments({
  comments,
  tall = false,
  onDelete,
}: {
  comments: any[]
  tall?: boolean
  onDelete?: (key: string) => void
}) {
  return (
    <Field label="Saved Comments">
      <div className={`${tall ? "h-[236px]" : "h-[180px]"} overflow-y-auto rounded-md border bg-muted/30 px-3 py-2 text-sm`}>
        {comments.length === 0 ? (
          <p className="text-muted-foreground">No saved comments yet.</p>
        ) : (
          <div className="divide-y">
            {comments.map((item, index) => {
              const itemKey = item._id ? String(item._id) : (item.changedAt || item.createdAt) + '-' + item.comment
              return (
                <div key={itemKey + '-' + index} className="space-y-1 py-2 first:pt-0">
                  <div className="flex items-start justify-between gap-2">
                    <p className="whitespace-pre-wrap break-words">{item.comment}</p>
                    {onDelete && (
                      <button
                        type="button"
                        onClick={() => onDelete(itemKey)}
                        className="shrink-0 rounded p-1 text-muted-foreground/60 transition-colors hover:bg-muted hover:text-destructive"
                        title="Delete comment from view"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    {item.changedBy?.name || item.createdBy?.name || "User"} • {new Date(item.changedAt || item.createdAt).toLocaleString()}
                  </p>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </Field>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label className="text-xs font-semibold text-muted-foreground">{label}</label>
      {children}
    </div>
  )
}

function DetailItem({ label, value }: { label: string, value: any }) {
  return (
    <div className="flex flex-col">
      <span className="text-xs text-muted-foreground uppercase font-semibold">{label}</span>
      <span className="mt-0.5 text-sm font-medium text-foreground">{value || '-'}</span>
    </div>
  )
}
