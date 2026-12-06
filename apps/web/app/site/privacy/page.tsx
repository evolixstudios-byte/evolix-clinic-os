import { loadSite } from "../../../lib/site";
export const metadata={title:"Booking privacy"};
export default async function Page(){
  const {clinic,branches}=await loadSite();
  const phone=branches.find((branch)=>branch.isMain)?.phone;
  return <main id="main" className="site-width legal"><p className="overline">{clinic.name}</p><h1>Booking privacy</h1><p>The booking form collects your name, mobile number, and appointment selection. The clinic uses these details to match an existing patient record or register a new one, reserve your appointment, and send verification and appointment updates.</p><p>A callback request also shares your chosen location and any scheduling note with the reception team. The clinic uses that information to follow up on the request. WhatsApp appointment updates require a separate opt-in, which clinic staff can withdraw at your request.</p><p>Clinic staff can access booking and inquiry details according to their role. If you have a question about your information, contact {clinic.name}{phone&&<> at <a href={"tel:"+phone}>{phone}</a></>}.</p></main>;
}
