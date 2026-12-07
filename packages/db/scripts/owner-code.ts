import { issueOwnerActivation } from "../../core/src/owner-activation";

const [email, ...nameParts] = process.argv.slice(2);
const result = issueOwnerActivation({ email, name: nameParts.join(" ") });
console.log("Enter this value for CLINICOS_OWNER_ACTIVATION in the server environment:");
console.log(JSON.stringify(result.config));
console.log("Send this one-time code privately to the platform owner: " + result.code);
