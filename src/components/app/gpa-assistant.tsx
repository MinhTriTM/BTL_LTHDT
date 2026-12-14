"use client";

import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { BrainCircuit, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { getGpaSuggestion } from "@/lib/actions";
import type { GpaCalculationAssistantOutput } from "@/ai/flows/gpa-calculation-assistant";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";

// Client-side mirror of the server rules (the server re-validates): a
// comma-separated list of letter/numeric grades, at most 200 characters.
const GRADE_TOKEN = String.raw`(?:[A-Fa-f][+-]?|\d{1,2}(?:\.\d{1,2})?)`;
const GRADES_PATTERN = new RegExp(
  String.raw`^\s*${GRADE_TOKEN}(?:\s*[,;]\s*${GRADE_TOKEN}|\s+${GRADE_TOKEN})*\s*$`
);

const formSchema = z.object({
  grades: z
    .string()
    .min(1, "Please enter at least one grade.")
    .max(200, "Grades must be at most 200 characters.")
    .regex(
      GRADES_PATTERN,
      "Enter a comma-separated list of grades (e.g. A, B+, C-)."
    ),
  accessToken: z.string().min(1, "Please enter the access code."),
});

export function GpaAssistant() {
  const [isOpen, setIsOpen] = useState(false);
  const [result, setResult] = useState<GpaCalculationAssistantOutput | null>(null);
  const [isPending, startTransition] = useTransition();
  const { toast } = useToast();

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      grades: "",
      accessToken: "",
    },
  });

  function onSubmit(values: z.infer<typeof formSchema>) {
    startTransition(async () => {
      setResult(null);
      const { output, error } = await getGpaSuggestion({
        grades: values.grades,
        accessToken: values.accessToken,
      });
      if (error) {
        toast({
          variant: "destructive",
          title: "An error occurred",
          description: error.message,
        });
        return;
      }
      setResult(output);
    });
  }

  const handleOpenChange = (open: boolean) => {
    if (!open) {
      form.reset();
      setResult(null);
    }
    setIsOpen(open);
  };

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <BrainCircuit className="mr-2 h-4 w-4" />
          GPA Assistant
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-headline">GPA Calculation Assistant</DialogTitle>
          <DialogDescription>
            Enter comma-separated grades (e.g., A, B+, C-) and the access code
            to get an AI-suggested GPA range.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="grades"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Grades</FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder="A+, B, C-, B+"
                      maxLength={200}
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="accessToken"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Access code</FormLabel>
                  <FormControl>
                    <Input
                      type="password"
                      autoComplete="off"
                      placeholder="Access code"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <Button type="submit" disabled={isPending} className="w-full">
              {isPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Analyzing...
                </>
              ) : (
                "Suggest GPA Range"
              )}
            </Button>
          </form>
        </Form>
        {result && (
          <Card className="mt-4 animate-in fade-in">
            <CardHeader>
              <CardTitle className="font-headline text-lg">Suggestion Result</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <div>
                <h4 className="font-semibold">Suggested GPA Range:</h4>
                <p className="text-primary font-bold">{result.suggestedGpaRange}</p>
              </div>
              <div>
                <h4 className="font-semibold">Reasoning:</h4>
                <p className="text-sm text-muted-foreground">{result.reasoning}</p>
              </div>
            </CardContent>
          </Card>
        )}
      </DialogContent>
    </Dialog>
  );
}
