"use client";

import { Button } from "@/components/ui/button";
import { exportModuleCSV, exportModulePDF, ModuleExportTable } from "@/lib/report-generator";
import { Download, FileText } from "lucide-react";
import { toast } from "sonner";

interface ModuleExportButtonsProps {
  buildTable: () => ModuleExportTable;
  testIdPrefix?: string;
}

export function ModuleExportButtons({
  buildTable,
  testIdPrefix = "module",
}: ModuleExportButtonsProps) {
  const handleCsv = () => {
    try {
      exportModuleCSV(buildTable());
      toast.success("CSV export downloaded");
    } catch (err) {
      console.error(err);
      toast.error("Failed to export CSV");
    }
  };

  const handlePdf = () => {
    try {
      exportModulePDF(buildTable());
      toast.success("PDF report downloaded");
    } catch (err) {
      console.error(err);
      toast.error("Failed to export PDF");
    }
  };

  return (
    <div className="flex items-center gap-1.5">
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={handleCsv}
        data-testid={`${testIdPrefix}-export-csv`}
        className="rounded-xl border-border bg-card hover:bg-accent text-xs h-9"
      >
        <Download className="mr-1.5 h-3.5 w-3.5" /> CSV
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={handlePdf}
        data-testid={`${testIdPrefix}-export-pdf`}
        className="rounded-xl border-border bg-card hover:bg-accent text-xs h-9"
      >
        <FileText className="mr-1.5 h-3.5 w-3.5 text-primary" /> PDF
      </Button>
    </div>
  );
}
