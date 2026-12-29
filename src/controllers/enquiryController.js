import Enquiry from '../models/Enquiry.js';
export async function createEnquiry(req,res){const {name,email,message}=req.body;if(!name||!email||!message)return res.status(400).json({message:'Name, email and message are required'});const item=await Enquiry.create(req.body);res.status(201).json({message:'Thank you. Our team will contact you shortly.',item});}
export async function listEnquiries(req,res){res.json({items:await Enquiry.find().sort({createdAt:-1})});}
export async function updateEnquiry(req,res){const item=await Enquiry.findByIdAndUpdate(req.params.id,{status:req.body.status},{new:true});if(!item)return res.status(404).json({message:'Enquiry not found'});res.json({item});}
