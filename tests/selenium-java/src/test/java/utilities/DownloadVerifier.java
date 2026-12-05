package utilities;

import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVParser;
import org.apache.commons.csv.CSVRecord;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellType;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.openqa.selenium.support.ui.FluentWait;

import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

public class DownloadVerifier {

    public static void cleanDirectory(Path dir) throws IOException {
        if (!Files.exists(dir)) {
            Files.createDirectories(dir);
            return;
        }
        try (var stream = Files.list(dir)) {
            for (Path p : stream.collect(Collectors.toList())) {
                if (Files.isRegularFile(p)) {
                    Files.deleteIfExists(p);
                }
            }
        }
    }

    public static File waitForDownloadedFile(Path downloadDir, String extension, Set<String> previousFiles) {
        String ext = extension.toLowerCase();
        FluentWait<Path> wait = new FluentWait<>(downloadDir)
                .withTimeout(Duration.ofSeconds(20))
                .pollingEvery(Duration.ofMillis(250));

        return wait.until(dir -> {
            File[] files = dir.toFile().listFiles();
            if (files == null) return null;
            for (File f : files) {
                String name = f.getName().toLowerCase();
                if (name.endsWith(".crdownload") || name.endsWith(".part") || name.endsWith(".tmp")) {
                    continue;
                }
                if (name.endsWith(ext) && !previousFiles.contains(f.getName()) && f.length() > 0) {
                    return f;
                }
            }
            return null;
        });
    }

    public static Set<String> snapshotFileNames(Path downloadDir) {
        File[] files = downloadDir.toFile().listFiles();
        if (files == null) return Set.of();
        return List.of(files).stream().map(File::getName).collect(Collectors.toSet());
    }

    public static String extractPdfText(File pdfFile) throws IOException {
        try (PDDocument doc = Loader.loadPDF(pdfFile)) {
            PDFTextStripper stripper = new PDFTextStripper();
            return stripper.getText(doc);
        }
    }

    public static int getPdfPageCount(File pdfFile) throws IOException {
        try (PDDocument doc = Loader.loadPDF(pdfFile)) {
            return doc.getNumberOfPages();
        }
    }

    public static List<String> getExcelSheetNames(File xlsxFile) throws IOException {
        try (FileInputStream fis = new FileInputStream(xlsxFile);
             Workbook wb = new XSSFWorkbook(fis)) {
            List<String> names = new ArrayList<>();
            for (int i = 0; i < wb.getNumberOfSheets(); i++) {
                names.add(wb.getSheetName(i));
            }
            return names;
        }
    }

    public static String getExcelSheetText(File xlsxFile, String sheetName) throws IOException {
        try (FileInputStream fis = new FileInputStream(xlsxFile);
             Workbook wb = new XSSFWorkbook(fis)) {
            Sheet sheet = wb.getSheet(sheetName);
            if (sheet == null) return "";
            StringBuilder sb = new StringBuilder();
            for (Row row : sheet) {
                for (Cell cell : row) {
                    if (cell.getCellType() == CellType.NUMERIC) {
                        sb.append(cell.getNumericCellValue()).append(" | ");
                    } else if (cell.getCellType() == CellType.FORMULA) {
                        sb.append("=").append(cell.getCellFormula()).append(" | ");
                    } else {
                        sb.append(cell.toString()).append(" | ");
                    }
                }
                sb.append("\n");
            }
            return sb.toString();
        }
    }

    public static List<CSVRecord> parseCsv(File csvFile) throws IOException {
        try (CSVParser parser = CSVParser.parse(csvFile, StandardCharsets.UTF_8, CSVFormat.DEFAULT)) {
            return parser.getRecords();
        }
    }
}
