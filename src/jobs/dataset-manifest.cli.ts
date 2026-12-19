import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { generateDatasetManifest } from '../modules/datasets/dataset-manifest-generator';

async function main(): Promise<void> {
  const [datasetDirectory, outputManifestPath, datasetVersion, schemaVersion, fileList] =
    process.argv.slice(2);

  if (!datasetDirectory || !outputManifestPath || !datasetVersion || !schemaVersion || !fileList) {
    console.error(
      'Usage: npm run dataset:manifest -- <dataset-directory> <output-manifest-path> <dataset-version> <schema-version> <file1,file2>',
    );
    process.exitCode = 1;
    return;
  }

  try {
    const files = fileList
      .split(',')
      .map((file) => file.trim())
      .filter(Boolean);

    const manifest = await generateDatasetManifest({
      datasetDirectory: path.resolve(datasetDirectory),
      datasetVersion,
      schemaVersion,
      files,
    });

    const outputPath = path.resolve(outputManifestPath);

    await mkdir(path.dirname(outputPath), { recursive: true });

    await writeFile(outputPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

    console.log('Dataset manifest generated successfully.');
    console.log(`Output: ${outputPath}`);
    console.log(`Dataset version: ${manifest.datasetVersion}`);
    console.log(`Schema version: ${manifest.schemaVersion}`);
    console.log(`Total records: ${manifest.totalRecordCount}`);
    console.log(`Total files: ${manifest.files.length}`);
  } catch (error) {
    console.error(
      'Manifest generation failed:',
      error instanceof Error ? error.message : String(error),
    );

    process.exitCode = 1;
  }
}

void main();