const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const crypto = require("crypto");

// You can use print statements as follows for debugging, they'll be visible when running tests.
// console.error("Logs from your program will appear here!");

// Uncomment this block to pass the first stage
const command = process.argv[2];

switch (command) {
  case "init":
    createGitDirectory();
    break;
  case "cat-file":
    readBlobObject();
    break;
  case "hash-object":
    hashObject();
    break;
  case "ls-tree":
    listTree();
    break;
  case "write-tree":
    writeTree();
    break;
  case "commit-tree":
    commitTree();
    break
  default:
    throw new Error(`Unknown command ${command}`);
}

function createGitDirectory() {
  fs.mkdirSync(path.join(process.cwd(), ".git"), { recursive: true });
  fs.mkdirSync(path.join(process.cwd(), ".git", "objects"), { recursive: true });
  fs.mkdirSync(path.join(process.cwd(), ".git", "refs"), { recursive: true });

  fs.writeFileSync(path.join(process.cwd(), ".git", "HEAD"), "ref: refs/heads/main\n");
  console.log("Initialized git directory");
}

function readBlobObject() {
  const hash = process.argv[4];
  if (!hash) {
    console.error("Please provide a valid object hash.");
    return;
  }
  const folder = hash.substring(0, 2);
  const file = hash.substring(2);
  const objectPath = path.join(process.cwd(), ".git", "objects", folder, file);

  try {
    const compressed = fs.readFileSync(objectPath);
    const decompressed = zlib.inflateSync(compressed);
    const content = decompressed.toString().split("\x00")[1];
    process.stdout.write(content);
  } catch (err) {
    console.error("Error reading blob object:", err.message);
  }
}

function hashObject() {
  let flag = process.argv[3];
  let filePath = process.argv[4];
  if (!filePath) {
    filePath = flag;
    flag = null;
  }
  filePath = path.resolve(process.cwd(), filePath);

  if (!fs.existsSync(filePath)) {
    throw new Error(`could not open '${filePath}' for reading: No such file or directory`);
  }

  let contents = fs.readFileSync(filePath);
  contents = Buffer.from(contents.toString().replace(/\r\n/g, "\n"));
  const fileLength = contents.length;
  const header = Buffer.from(`blob ${fileLength}\0`);
  const blobBuffer = Buffer.concat([header, contents]);

  const hash = crypto.createHash("sha1").update(blobBuffer).digest("hex");

  if (flag && flag === "-w") {
    const folder = hash.slice(0, 2);
    const file = hash.slice(2);
    const folderPath = path.join(process.cwd(), ".git", "objects", folder);

    if (!fs.existsSync(folderPath)) {
      fs.mkdirSync(folderPath);
    }
    fs.writeFileSync(path.join(folderPath, file), zlib.deflateSync(blobBuffer));
  }

  process.stdout.write(hash)

}


function listTree() {
  let flag = process.argv[3];
  let hash = process.argv[4];
  if (!hash && flag === "--name-only") return;
  if (!hash) {
    hash = flag;
    flag = null;
  }

  const folder = hash.substring(0, 2);
  const file = hash.substring(2);
  const filePath = path.join(process.cwd(), ".git", "objects", folder, file);

  if (!fs.existsSync(filePath)) {
    console.error("Error: file does not exist");
    return;
  }

  try {
    const compressed = fs.readFileSync(filePath);
    const decompressed = zlib.inflateSync(compressed);

    const headerEnd = decompressed.indexOf(0);
    let i = headerEnd + 1;
    const entries = [];

    while (i < decompressed.length) {
      const modeEnd = decompressed.indexOf(0x20, i);
      const mode = decompressed.slice(i, modeEnd).toString();

      const nameEnd = decompressed.indexOf(0x00, modeEnd + 1);
      const name = decompressed.slice(modeEnd + 1, nameEnd).toString();

      const shaStart = nameEnd + 1;
      const sha = decompressed.slice(shaStart, shaStart + 20).toString("hex");

      entries.push({ mode, name, sha });

      i = shaStart + 20;
    }

    if (flag === "--name-only") {
      entries.forEach(entry => {
        process.stdout.write(`${entry.name}\n`);
      });
    } else {
      entries.forEach(entry => {
        process.stdout.write(`${entry.mode} blob ${entry.sha}\t${entry.name}\n`);
      });
    }

  } catch (err) {
    console.error("Error reading tree object:", err.message);
  }
}

function writeTree() {

  function writeFileBlob(filePath) {
    const contents = fs.readFileSync(filePath);
    const length = contents.length;

    const header = Buffer.from(`blob ${length}\0`);
    const blobBuffer = Buffer.concat([header, contents]);
    const hash = crypto.createHash("sha1").update(blobBuffer).digest("hex");

    const folder = hash.slice(0, 2);
    const file = hash.slice(2);
    const folderPath = path.join(process.cwd(), ".git", "objects", folder);
    if (!fs.existsSync(folderPath)) {
      fs.mkdirSync(folderPath);
    }
    fs.writeFileSync(path.join(folderPath, file), zlib.deflateSync(blobBuffer));
    return hash;
  }

  function recursiveCreateTree(basePath) {
    const dirContents = fs.readdirSync(basePath);
    const result = [];
    for (const content of dirContents) {
      if (content === ".git") continue;

      const currentPath = path.join(basePath, content);
      const stat = fs.statSync(currentPath);

      if (stat.isDirectory()) {
        const sha = recursiveCreateTree(currentPath);
        if (sha) {
          result.push({
            mode: "40000",
            basename: path.basename(currentPath),
            sha,
          });
        }
      } else if (stat.isFile()) {
        const sha = writeFileBlob(currentPath);
        result.push({
          mode: "100644",
          basename: path.basename(currentPath),
          sha,
        });
      }
    }

    const treeData = result.reduce((acc, current) => {
      const { mode, basename, sha } = current;
      return Buffer.concat([
        acc,
        Buffer.from(`${mode} ${basename}\0`),
        Buffer.from(sha, "hex"),
      ]);
    }, Buffer.alloc(0));

    const tree = Buffer.concat([
      Buffer.from(`tree ${treeData.length}\0`),
      treeData,
    ]);

    const hash = crypto.createHash("sha1").update(tree).digest("hex");
    const folder = hash.slice(0, 2);
    const file = hash.slice(2);

    const treeFolderPath = path.join(process.cwd(), ".git", "objects", folder);

    if (!fs.existsSync(treeFolderPath)) {
      fs.mkdirSync(treeFolderPath);
    }
    fs.writeFileSync(path.join(treeFolderPath, file), zlib.deflateSync(tree));

    return hash;
  }

  const sha = recursiveCreateTree(process.cwd());
  process.stdout.write(sha);
}

function commitTree() {
  const treeSha = process.argv[3];
  const parentSha = process.argv[4];
  const commitMessage = process.argv[5];

  let lines = [
    `tree ${treeSha}\n`,
  ];

  if (parentSha) {
    lines.push(`parent ${parentSha}\n`);
  }

  const author = "Aakanksha Kumari <aakanksha@gmail.com>";
  const timestamp = Math.floor(Date.now() / 1000);
  const timezone = "+0000";

  lines.push(`author ${author} ${timestamp} ${timezone}\n`);
  lines.push(`committer ${author} ${timestamp} ${timezone}\n`);
  lines.push(`\n${commitMessage}\n`);

  const commitContentBuffer = Buffer.from(lines.join(""));

  const header = `commit ${commitContentBuffer.length}\0`;
  const data = Buffer.concat([Buffer.from(header), commitContentBuffer]);

  const hash = crypto.createHash("sha1").update(data).digest("hex");
  const folder = hash.slice(0, 2);
  const file = hash.slice(2);

  const folderPath = path.join(process.cwd(), ".git", "objects", folder);
  if (!fs.existsSync(folderPath)) {
    fs.mkdirSync(folderPath);
  }
  fs.writeFileSync(path.join(folderPath, file), zlib.deflateSync(data));

  process.stdout.write(hash);
}