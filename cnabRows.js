'use strict';
import path from 'path'
import { readFile } from 'fs/promises'
import { fileURLToPath } from 'url';

import yargs from 'yargs'
import chalk from 'chalk'

import { writeFile } from 'fs/promises';

const optionsYargs = yargs(process.argv.slice(2))
  .usage('Uso: $0 [options]')
  .option("f", { alias: "from", describe: "posição inicial de pesquisa da linha do Cnab", type: "number", demandOption: false })
  .option("t", { alias: "to", describe: "posição final de pesquisa da linha do Cnab", type: "number", demandOption: false })
  .option("s", { alias: "segment", describe: "tipo de segment", type: "string", demandOption: false })
  .option("S", { alias: "segmentList", describe: "Busque por mais de um segumento Exem: -S 0010001300001P 0010001300005Q", type: "array", demandOption: false })
  .option("p", { alias: "customPath", describe: "caminho personalizado Exem: C:\/diretório\/cnab\/cnabFiles.rem", type: "string", demandOption: false })
  .option("n", { alias: "searchByName", describe: "Busque empresas pelo nome", type: "string", demandOption: false })
  .option("j", { alias: "JSONFormat", describe: "exporta o resultado para um arquivo .JSON, OBS: apenas para opção -n", type: "boolean", demandOption: false })
  .example('$0 -f 21 -t 34 -s p', 'lista a linha e campo que from e to do cnab')
  .argv;

const { from, to, segment, segmentList, customPath, searchByName, JSONFormat } = optionsYargs

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const file = path.resolve(customPath || `${__dirname}/cnabExample.rem`)


const sliceArrayPosition = (arr, ...positions) => [...arr].slice(...positions)

const messageLog = (segment, segmentType, from, to) => `
----- Cnab linha ${segmentType} -----

posição from: ${chalk.inverse.bgBlack(from)}

posição to: ${chalk.inverse.bgBlack(to)}

item isolado: ${chalk.inverse.bgBlack(segment.substring(from - 1, to))}

item dentro da linha P: 
  ${segment.substring(0, from)}${chalk.inverse.bgBlack(segment.substring(from - 1, to))}${segment.substring(to)}

----- FIM ------
`

const handleSegmentList = (segmentListParam, extractedNames) => {
  let output = chalk.bold('\n🔍 Search Results for Segments:\n')

  segmentListParam.forEach((segmentCode, index) => {
    const companyName = extractedNames[index]?.[0] || chalk.red('[NAME NOT FOUND]')
    const segmentType = segmentCode.slice(-1).toUpperCase()
    
    output += `
${chalk.greenBright('Segment:')} ${chalk.cyan(segmentCode)}
${chalk.greenBright('Type:')} ${segmentType}
${chalk.greenBright('Extracted Company Name:')} ${chalk.yellow(companyName)}
---------------------------------------------------
`
  })

  return output
}

const log = console.log

console.time('leitura Async')

readFile(file, 'utf8')
  .then(file => {
    const cnabArray = file.split('\n')

    const cnabHeader = sliceArrayPosition(cnabArray, 0, 2)
    const cnabBodysegmentP = [], cnabBodysegmentQ = [], cnabBodysegmentR = []

    cnabArray.forEach(line =>{

      const fisrtSpace = line.indexOf(' ')
      if (line[fisrtSpace - 1] === "P") {
        cnabBodysegmentP.push(line)
      }
      if (line[fisrtSpace - 1] === "Q") {
        cnabBodysegmentQ.push(line)
      }
      if (line[fisrtSpace - 1] === "R") {
        cnabBodysegmentR.push(line)
      }
    })

    const cnabTail = sliceArrayPosition(cnabArray, -2)

    if (segment) {      
      if (segment.toUpperCase() === "P") {
        log(messageLog(cnabBodysegmentP, "P", from, to))
        return
      }

      if (segment.toUpperCase() === "Q") {
        log(messageLog(cnabBodysegmentQ, "Q", from, to))
        return
      }

      if (segment.toUpperCase() === "R") {
        log(messageLog(cnabBodysegmentR, "R", from, to))
        return
      }
    }

    if (segmentList) {
      const segmentIndex = searchSegmentList(
        segmentList, 
        cnabBodysegmentP, 
        cnabBodysegmentQ, 
        cnabBodysegmentR
      )
      const businessNames = []
      segmentIndex.forEach(index => businessNames.push(nameBusinessExtract([cnabBodysegmentQ[index]])))
      log(handleSegmentList(segmentList, businessNames))
    }

    if (searchByName) {
      const matchingLines = cnabArray
        .map((line, index) => ({ line, index }))
        .filter(obj =>
          obj.line.toUpperCase().includes(searchByName.toUpperCase())
        );

      log('Search term:', searchByName);
      
      if (matchingLines.length > 0) {
        log(`Found ${matchingLines.length} match(es):`);

        const matchingReturn = matchingLines.map(match => {
        const segmentChar = match.line.slice(0, match.line.indexOf(' '));
        const name = nameBusinessExtract([match.line])[0]; // extrai nome da empresa

        return {
          index: match.index,
          segment: segmentChar,
          name
        };
      });
        matchingReturn.forEach(match => {
log(`
${chalk.greenBright('Line:')} ${match.index +1}
${chalk.greenBright('Segment:')} ${chalk.cyan(match.segment)}
${chalk.greenBright('Extracted Company Name:')} ${chalk.yellow(match.name)}
-----------------------------------------------------------
`)
        });
        if (JSONFormat) exportToJSON(matchingLines.map(match => match.line), matchingLines.map(match => match.index) );
      } else {
        log('Name not found in CNAB file')
      }
    }
  })
  .catch(error => {
    log("🚀 ~ file: cnabRows.js ~ line 76 ~ error", error)
  })
console.timeEnd('leitura Async')

function nameBusinessExtract(line) {
  const keyWordsToBreak = ['AVENIDA', 'AV', 'RUA', 'RODOVIA', 'TRAVESSA', 'ALAMEDA', 'LARGO', 'PRAÇA'];
  const regexEndereco = new RegExp(keyWordsToBreak.join('|'), 'i');

  return line.map(r => {
    const fisrtSpace = r.substring(r.indexOf(' ') + 1).trim();
    const nameStart = fisrtSpace.replace(/^\d{18}/, '').trim();
    let indexAddress = -1;
    for (let word of keyWordsToBreak) {
      const idx = nameStart.toUpperCase().indexOf(word);
      if (idx !== -1 && (indexAddress === -1 || idx < indexAddress)) {
        indexAddress = idx;
      }
    }

    const nameBusiness = indexAddress !== -1
      ? nameStart.substring(0, indexAddress).trim()
      : nameStart.trim();

    return nameBusiness;
  });
}

function searchSegmentList(
  segmentListParam, 
  cnabBodysegmentP, 
  cnabBodysegmentQ, 
  cnabBodysegmentR
) {
  const idx = []

  try {
    segmentListParam.forEach(segment => {
      const lastChar = segment.slice(-1).toUpperCase()

      if (lastChar === "P") {
        const segmentIndex = cnabBodysegmentP.findIndex(r => r.startsWith(segment))
        idx.push(segmentIndex)
      }

      if (lastChar === "Q") {
        const segmentIndex = cnabBodysegmentQ.findIndex(r => r.startsWith(segment))
        idx.push(segmentIndex)
      }

      if (lastChar === "R") {
        const segmentIndex = cnabBodysegmentR.findIndex(r => r.startsWith(segment))
        idx.push(segmentIndex)
      }
    })

    return idx
  } catch (error) {
    log(`Erro ao buscar segmentos`, error)
    return []
  }
}

function extractAddress(line) {
  const keyWordsToBreak = ['AVENIDA', 'RUA', 'ALAMEDA', 'TRAVESSA', 'LARGO', 'PRAÇA'];

  let addressStartIndex = -1;
  for (let word of keyWordsToBreak) {
    const idx = line.toUpperCase().indexOf(word);
    if (idx !== -1) {
      addressStartIndex = idx;
      break;
    }
  }
  const address = line.slice(addressStartIndex).trim();

  const cepMatch = address.match(/\d{8}/);

  const addressUntilCEP = address.slice(0, address.indexOf(cepMatch[0]) + cepMatch[0].length).trim();

  return addressUntilCEP;
}

function exportToJSON(list, position) {  
  const jsonOutput = list.map((segment, index) => ({
    position: position[index] + 1,
    segment: segment.slice(0,segment.indexOf(' ')),
    companyName: nameBusinessExtract([segment])[0] || 'Unknown',
    companyAddress: extractAddress(segment).trim() || 'Unknown Address',
  }));

  try {
    const now = new Date('dd_mm_yy_HH_MM_SS')
    const jsonFilePath = path.resolve(customPath || `${__dirname}/${generateFilename()}`);
    writeFile(jsonFilePath, JSON.stringify(jsonOutput, null, 2), 'utf8')
      .then(() => log(`JSON file created at ${jsonFilePath}`))
      .catch((error) => console.error(`Error while exporting to JSON: ${error.message}`));
  } catch (error) {
    console.error(`Error exporting to JSON: ${error.message}`);
  }
}

function generateFilename() {
  const now = new Date();

  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  const seconds = String(now.getSeconds()).padStart(2, '0');

  const filename = `exportedFile_${year}-${month}-${day}_${hours}-${minutes}-${seconds}.json`;

  return filename;
}
