import { useState, useRef, useEffect } from "react";
import { useLocation } from "wouter";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Sparkles, FileText, Eye, Mic, Square } from "lucide-react";

// Type declarations for Browser SpeechRecognition API
declare global {
  interface Window {
    SpeechRecognition: any;
    webkitSpeechRecognition: any;
  }
}

interface SpeechRecognitionEvent {
  results: {
    [index: number]: {
      [index: number]: {
        transcript: string;
      };
      isFinal: boolean;
    };
    length: number;
  };
  resultIndex: number;
}

interface SpeechRecognitionErrorEvent {
  error: string;
  message: string;
}
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { useNotifications } from "@/contexts/NotificationContext";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { DocumentPreview } from "@/components/document-preview";
import type { InsertDocument, Settings } from "@shared/schema";

export default function NoteEditor() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const { addNotification } = useNotifications();
  const [companyName, setCompanyName] = useState("");
  const [projectName, setProjectName] = useState("");
  const [originalNote, setOriginalNote] = useState("");
  const [refinedNote, setRefinedNote] = useState("");
  const [isRefining, setIsRefining] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [docType, setDocType] = useState("");
  const [highlightField, setHighlightField] = useState<string | null>(null);

  // Voice recording state
  const [isRecording, setIsRecording] = useState(false);
  const [isSpeechSupported, setIsSpeechSupported] = useState(false);
  const [selectedLanguage, setSelectedLanguage] = useState("en-IN");
  
  // Refs for speech recognition
  const recognitionRef = useRef<any>(null);
  const currentSessionTextRef = useRef("");

  const documentNameRef = useRef<HTMLInputElement>(null);
  const contentRef = useRef<HTMLTextAreaElement>(null);
  const docTypeRef = useRef<HTMLButtonElement>(null);

  // Language options for voice recognition
  // Update this array to add/remove language support
  const languageOptions = [
    { code: "en-IN", label: "English (India)" },
    { code: "hi-IN", label: "Hindi (हिंदी)" },
    { code: "mr-IN", label: "Marathi (मराठी)" },
    { code: "en-US", label: "English (US)" },
    { code: "en-GB", label: "English (UK)" },
    { code: "ta-IN", label: "Tamil (தமிழ்)" },
    { code: "te-IN", label: "Telugu (తెలుగు)" },
    { code: "gu-IN", label: "Gujarati (ગુજરાતી)" },
    { code: "kn-IN", label: "Kannada (ಕನ್ನಡ)" },
    { code: "ml-IN", label: "Malayalam (മലയാളം)" },
    { code: "bn-IN", label: "Bengali (বাংলা)" },
    { code: "pa-IN", label: "Punjabi (ਪੰਜਾਬੀ)" },
  ];

  // Detect browser speech recognition support
  useEffect(() => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    setIsSpeechSupported(!!SpeechRecognition);
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (recognitionRef.current && isRecording) {
        recognitionRef.current.stop();
      }
    };
  }, [isRecording]);

  const { data: settings } = useQuery<Settings>({
    queryKey: ["/api/settings"],
  });

  const focusField = (fieldType: 'documentName' | 'content' | 'docType') => {
    let ref;
    if (fieldType === 'documentName') ref = documentNameRef;
    else if (fieldType === 'content') ref = contentRef;
    else if (fieldType === 'docType') ref = docTypeRef;

    if (ref?.current) {
      ref.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(() => {
        ref.current?.focus();
      }, 300);
      setHighlightField(fieldType);
      setTimeout(() => {
        setHighlightField(null);
      }, 2000);
    }
  };

  // Start voice recording
  const startRecording = () => {
    if (!isSpeechSupported) {
      toast({
        title: "Not Supported",
        description: "Voice recording requires Chrome or Edge browser",
        variant: "destructive",
      });
      return;
    }

    // Lazily create recognition instance on first use
    if (!recognitionRef.current) {
      const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      const recognition = new SpeechRecognition();
      
      // Configure recognition
      recognition.continuous = true; // Keep listening until stopped
      recognition.interimResults = true; // Get interim results
      
      // Set language - Change this to support different languages
      // Examples: "en-US", "hi-IN", "mr-IN", "ta-IN", etc.
      recognition.lang = selectedLanguage;

      // Handle recognition results
      recognition.onresult = (event: SpeechRecognitionEvent) => {
        let interimTranscript = "";
        let finalTranscript = "";

        // Iterate through results from the last processed index
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const transcript = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            finalTranscript += transcript;
          } else {
            interimTranscript += transcript;
          }
        }

        // Update current session text with interim results
        currentSessionTextRef.current = interimTranscript;

        // When we get final results, append to the note
        if (finalTranscript) {
          setOriginalNote((prev) => {
            // Add a space or newline separator if there's existing content
            const separator = prev && !prev.endsWith("\n") && !prev.endsWith(" ") ? " " : "";
            return prev + separator + finalTranscript;
          });
          currentSessionTextRef.current = ""; // Reset interim text
        }
      };

      // Handle errors
      recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
        console.error("Speech recognition error:", event.error);
        setIsRecording(false);
        
        let errorMessage = "Voice recognition failed";
        if (event.error === "not-allowed") {
          errorMessage = "Microphone permission denied. Please allow microphone access.";
        } else if (event.error === "no-speech") {
          errorMessage = "No speech detected. Please try again.";
        } else if (event.error === "network") {
          errorMessage = "Network error. Please check your connection.";
        }

        toast({
          title: "Recording Error",
          description: errorMessage,
          variant: "destructive",
        });
      };

      // Handle recognition end
      recognition.onend = () => {
        setIsRecording(false);
        currentSessionTextRef.current = "";
      };

      recognitionRef.current = recognition;
    }

    // Update language if changed
    if (recognitionRef.current) {
      recognitionRef.current.lang = selectedLanguage;
    }

    // Start recognition
    try {
      recognitionRef.current.start();
      setIsRecording(true);
      toast({
        title: "Recording Started",
        description: `Listening in ${languageOptions.find(l => l.code === selectedLanguage)?.label}...`,
      });
    } catch (error) {
      console.error("Failed to start recording:", error);
      toast({
        title: "Error",
        description: "Failed to start recording. Please try again.",
        variant: "destructive",
      });
    }
  };

  // Stop voice recording
  const stopRecording = () => {
    if (recognitionRef.current && isRecording) {
      recognitionRef.current.stop();
      setIsRecording(false);
      toast({
        title: "Recording Stopped",
        description: "Voice recording has been stopped",
      });
    }
  };

  const saveDocumentMutation = useMutation({
    mutationFn: async (data: InsertDocument) => {
      const response = await apiRequest("POST", "/api/documents", data);
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/documents"] });
      addNotification("Document Generated", `Your ${docType.toUpperCase()} document has been created successfully`);
      toast({
        title: "Success",
        description: "Document saved successfully!",
      });
      setShowPreview(false);
      setCompanyName("");
      setProjectName("");
      setOriginalNote("");
      setRefinedNote("");
      setDocType("");
      setLocation("/files");
    },
    onError: () => {
      toast({
        title: "Error",
        description: "Failed to save document. Please try again.",
        variant: "destructive",
      });
    },
  });

  const handleRefine = async () => {
    setIsRefining(true);
    console.log("Refining with AI:", originalNote);
    
    setTimeout(() => {
      setRefinedNote(`REFINED VERSION:\n\n${originalNote}\n\nAdditional Context:\n- Clear objectives defined\n- Stakeholder requirements documented\n- Success criteria established\n- Timeline considerations included`);
      addNotification("AI Refinement Complete", "Your notes have been refined successfully");
      setIsRefining(false);
    }, 2000);
  };

  const handleGenerateDocument = () => {
    if (!projectName.trim()) {
      focusField('documentName');
      toast({
        title: "Document Name Required",
        description: "Please enter a document name to continue",
        variant: "destructive",
      });
      return;
    }

    if (!originalNote && !refinedNote) {
      focusField('content');
      toast({
        title: "Content Required",
        description: "Please write your note before generating document",
        variant: "destructive",
      });
      return;
    }

    if (!docType) {
      focusField('docType');
      toast({
        title: "Document Type Required",
        description: "Please select a document type",
        variant: "destructive",
      });
      return;
    }

    console.log("Generating document:", { type: docType, content: refinedNote || originalNote });
    setShowPreview(true);
  };

  const handleConfirmGenerate = async () => {
    const content = refinedNote || originalNote;
    const getDocTypeName = (type: string) => {
      switch (type) {
        case "brd":
          return "Business Requirement Document";
        case "srs":
          return "Software Requirement Specification";
        case "sdd":
          return "System Design Document";
        case "po":
          return "Purchase Order";
        default:
          return "Document";
      }
    };
    const docTypeName = getDocTypeName(docType);
    const timestamp = new Date().toISOString().split('T')[0];
    
    const documentName = projectName.trim() || `${docTypeName} - ${timestamp}`;
    
    await saveDocumentMutation.mutateAsync({
      name: documentName,
      type: docType,
      content,
      originalNote,
      refinedNote: refinedNote || null,
      companyName: companyName || null,
      projectName: projectName || null,
    });
  };

  return (
    <div className="p-8 space-y-8 bg-gradient-to-br from-primary/5 via-background to-accent/5 min-h-full">
      <div>
        <h1 className="text-3xl font-bold bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent">
          Note Editor
        </h1>
        <p className="text-muted-foreground mt-2">
          Write your requirements and refine them with AI before generating documents
        </p>
      </div>

      <Card className="shadow-lg border-2">
        <CardHeader className="bg-gradient-to-r from-primary/10 to-transparent">
          <CardTitle className="text-xl">Document Information</CardTitle>
        </CardHeader>
        <CardContent className="pt-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="company-name">Company Name</Label>
              <Input
                id="company-name"
                placeholder="Enter company name"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                data-testid="input-company-name"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="project-name">Document Name</Label>
              <Input
                ref={documentNameRef}
                id="project-name"
                placeholder="Enter document name"
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                className={highlightField === 'documentName' ? 'ring-2 ring-destructive animate-pulse' : ''}
                data-testid="input-project-name"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="shadow-lg border-2">
          <CardHeader className="bg-gradient-to-r from-primary/10 to-transparent">
            <CardTitle className="text-xl">Your Note</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <Label>Your Notes</Label>
                <div className="flex items-center gap-2 flex-wrap">
                  <Select value={selectedLanguage} onValueChange={setSelectedLanguage}>
                    <SelectTrigger 
                      className="w-[180px]"
                      disabled={isRecording || !isSpeechSupported}
                      data-testid="select-voice-language"
                    >
                      <SelectValue placeholder="Select language" />
                    </SelectTrigger>
                    <SelectContent>
                      {languageOptions.map((lang) => (
                        <SelectItem key={lang.code} value={lang.code}>
                          {lang.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {!isRecording ? (
                    <Button
                      onClick={startRecording}
                      disabled={!isSpeechSupported}
                      variant="outline"
                      size="sm"
                      className="gap-2"
                      title={!isSpeechSupported ? "Voice recording requires Chrome or Edge browser" : "Start voice recording"}
                      data-testid="button-start-recording"
                    >
                      <Mic className="w-4 h-4" />
                      Start Recording
                    </Button>
                  ) : (
                    <Button
                      onClick={stopRecording}
                      variant="destructive"
                      size="sm"
                      className="gap-2"
                      data-testid="button-stop-recording"
                    >
                      <Square className="w-4 h-4" />
                      Stop
                    </Button>
                  )}
                </div>
              </div>
              <Textarea
                ref={contentRef}
                placeholder="Start writing your business requirements here...&#10;&#10;Example:&#10;- Project objective&#10;- Key stakeholders&#10;- Main features required&#10;- Timeline and budget constraints&#10;&#10;Or click 'Start Recording' to use voice input"
                className={`min-h-[250px] resize-none ${highlightField === 'content' ? 'ring-2 ring-destructive animate-pulse' : ''}`}
                value={originalNote}
                onChange={(e) => setOriginalNote(e.target.value)}
                data-testid="textarea-original-note"
              />
            </div>
            <Button
              onClick={handleRefine}
              disabled={!originalNote || isRefining}
              className="w-full gap-2 shadow-lg bg-gradient-to-r from-accent to-primary hover:shadow-xl transition-all"
              data-testid="button-refine-ai"
            >
              <Sparkles className="w-4 h-4" />
              {isRefining ? "Refining..." : "Refine with AI"}
            </Button>
          </CardContent>
        </Card>

        <Card className="shadow-lg border-2">
          <CardHeader className="bg-gradient-to-r from-accent/10 to-transparent">
            <CardTitle className="text-xl">Refined Note</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <Textarea
              placeholder="AI-refined version will appear here..."
              className="min-h-[250px] resize-none"
              value={refinedNote}
              onChange={(e) => setRefinedNote(e.target.value)}
              data-testid="textarea-refined-note"
            />
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>Document Type</Label>
                <Select value={docType} onValueChange={setDocType}>
                  <SelectTrigger 
                    ref={docTypeRef}
                    className={highlightField === 'docType' ? 'ring-2 ring-destructive animate-pulse' : ''}
                    data-testid="select-document-type"
                  >
                    <SelectValue placeholder="Select format" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="brd">Business Requirement Document (BRD)</SelectItem>
                    <SelectItem value="srs">Software Requirement Specification (SRS)</SelectItem>
                    <SelectItem value="sdd">System Design Document (SDD)</SelectItem>
                    <SelectItem value="po">Purchase Order (PO)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Button
                onClick={handleGenerateDocument}
                className="w-full gap-2 shadow-lg bg-gradient-to-r from-primary to-accent hover:shadow-xl transition-all"
                data-testid="button-generate-document"
              >
                <FileText className="w-4 h-4" />
                Generate Document
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      <Dialog open={showPreview} onOpenChange={setShowPreview}>
        <DialogContent className="max-w-4xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Eye className="w-5 h-5" />
              Document Preview
            </DialogTitle>
            <DialogDescription>
              Review your document before saving
            </DialogDescription>
          </DialogHeader>
          <DocumentPreview
            docType={docType}
            content={refinedNote || originalNote}
            companyName={companyName}
            projectName={projectName}
            generatedAt={new Date()}
            settings={settings}
          />
          <DialogFooter>
            <Button 
              variant="outline" 
              onClick={() => setShowPreview(false)} 
              disabled={saveDocumentMutation.isPending}
              data-testid="button-cancel-preview"
            >
              Cancel
            </Button>
            <Button 
              onClick={handleConfirmGenerate} 
              disabled={saveDocumentMutation.isPending}
              data-testid="button-confirm-save"
            >
              {saveDocumentMutation.isPending ? "Saving..." : "Confirm & Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
