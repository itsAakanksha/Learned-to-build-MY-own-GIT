const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

// You can use print statements as follows for debugging, they'll be visible when running tests.
// console.error("Logs from your program will appear here!");

// Uncomment this block to pass the first stage
const command = process.argv[2];

switch (command) {
  case "init":
    createGitDirectory();
  case "cat-file":
    readBlobObject();
    break;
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