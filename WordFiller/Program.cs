using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using DocumentFormat.OpenXml;
using DocumentFormat.OpenXml.Packaging;
using DocumentFormat.OpenXml.Wordprocessing;
using Newtonsoft.Json;

namespace WordFiller
{
    class Program
    {
        static void Main(string[] args)
        {
            if (args.Length < 1)
            {
                Console.Error.WriteLine("用法: WordFiller <命令> [参数...]");
                Console.Error.WriteLine("命令:");
                Console.Error.WriteLine("  extract <Word文件>              - 提取表格结构");
                Console.Error.WriteLine("  fill <输入文件> <输出文件> <JSON数据>");
                Environment.Exit(1);
            }

            string command = args[0].ToLower();

            try
            {
                switch (command)
                {
                    case "extract":
                        if (args.Length < 2) { Console.Error.WriteLine("用法: WordFiller extract <Word文件>"); Environment.Exit(1); }
                        ExtractTableStructure(args[1]);
                        break;

                    case "fill":
                        if (args.Length < 4) { Console.Error.WriteLine("用法: WordFiller fill <输入文件> <输出文件> <JSON数据>"); Environment.Exit(1); }
                        FillWordDocument(args[1], args[2], args[3]);
                        break;

                    default:
                        Console.Error.WriteLine($"未知命令: {command}");
                        Environment.Exit(1);
                        break;
                }
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine($"错误: {ex.Message}");
                Console.Error.WriteLine(ex.StackTrace);
                Environment.Exit(1);
            }
        }

        #region 提取表格结构

        static void ExtractTableStructure(string filePath)
        {
            var tablesInfo = new List<Dictionary<string, object>>();

            using (WordprocessingDocument doc = WordprocessingDocument.Open(filePath, false))
            {
                var body = doc.MainDocumentPart.Document.Body;
                var tables = body.Descendants<Table>().ToList();

                Console.Error.WriteLine($"文档中找到 {tables.Count} 个表格");

                for (int tableIndex = 0; tableIndex < tables.Count; tableIndex++)
                {
                    var table = tables[tableIndex];
                    var tableInfo = ExtractTableInfo(table, tableIndex);
                    tablesInfo.Add(tableInfo);
                }
            }

            var result = new { tables = tablesInfo };
            Console.WriteLine(JsonConvert.SerializeObject(result, Formatting.Indented));
        }

        static Dictionary<string, object> ExtractTableInfo(Table table, int tableIndex)
        {
            var tableInfo = new Dictionary<string, object>();
            tableInfo["index"] = tableIndex;

            var rows = table.Elements<TableRow>().ToList();
            var data = new List<List<string>>();

            foreach (var row in rows)
            {
                var rowData = new List<string>();
                var cells = row.Elements<TableCell>().ToList();

                foreach (var cell in cells)
                {
                    string cellText = GetCellText(cell);
                    rowData.Add(cellText);
                }

                data.Add(rowData);
            }

            tableInfo["rows"] = rows.Count;
            tableInfo["cols"] = data.Count > 0 ? data[0].Count : 0;
            tableInfo["data"] = data;

            return tableInfo;
        }

        static string GetCellText(TableCell cell)
        {
            return string.Join("", cell.Descendants<Text>().Select(t => t.Text));
        }

        #endregion

        #region 填写 Word 文档

        static void FillWordDocument(string inputPath, string outputPath, string jsonData)
        {
            // 复制文件
            File.Copy(inputPath, outputPath, true);

            // 解析 JSON 数据
            var fields = JsonConvert.DeserializeObject<List<FieldData>>(jsonData);
            if (fields == null || fields.Count == 0)
            {
                Console.WriteLine("没有填写数据");
                return;
            }

            using (WordprocessingDocument doc = WordprocessingDocument.Open(outputPath, true))
            {
                var body = doc.MainDocumentPart.Document.Body;
                var tables = body.Descendants<Table>().ToList();

                int filledCount = 0;

                foreach (var field in fields)
                {
                    if (FillFieldInTables(tables, field.label, field.value))
                    {
                        filledCount++;
                    }
                }

                doc.MainDocumentPart.Document.Save();

                var result = new
                {
                    success = true,
                    filledCount = filledCount,
                    totalFields = fields.Count
                };

                Console.WriteLine(JsonConvert.SerializeObject(result, Formatting.Indented));
            }
        }

        static bool FillFieldInTables(List<Table> tables, string label, string value)
        {
            foreach (var table in tables)
            {
                var rows = table.Elements<TableRow>().ToList();

                for (int i = 0; i < rows.Count; i++)
                {
                    var cells = rows[i].Elements<TableCell>().ToList();

                    for (int j = 0; j < cells.Count; j++)
                    {
                        var cellText = GetCellText(cells[j]);

                        // 检查是否匹配标签
                        if (cellText.Contains(label))
                        {
                            TableCell targetCell = null;

                            // 策略1: 右侧单元格
                            if (j + 1 < cells.Count)
                            {
                                targetCell = cells[j + 1];
                            }
                            // 策略2: 下方单元格
                            else if (i + 1 < rows.Count)
                            {
                                var nextRowCells = rows[i + 1].Elements<TableCell>().ToList();
                                if (j < nextRowCells.Count)
                                {
                                    targetCell = nextRowCells[j];
                                }
                            }

                            if (targetCell != null)
                            {
                                SetCellText(targetCell, value);
                                return true;
                            }
                        }
                    }
                }
            }
            return false;
        }

        static void SetCellText(TableCell cell, string text)
        {
            // 1. 清空单元格内容
            cell.RemoveAllChildren<Paragraph>();

            // 2. 创建新段落
            var paragraph = new Paragraph();
            var run = new Run();
            var textElement = new Text(text ?? "") { Space = SpaceProcessingModeValues.Preserve };

            // 3. 组装结构
            run.Append(textElement);
            paragraph.Append(run);
            cell.Append(paragraph);
        }

        #endregion

        #region 数据结构

        class FieldData
        {
            public string label { get; set; }
            public string value { get; set; }
        }

        #endregion
    }
}