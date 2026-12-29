import mongoose from 'mongoose';
const schema=new mongoose.Schema({name:{type:String,required:true},email:{type:String,required:true},phone:String,subject:String,message:{type:String,required:true},status:{type:String,enum:['new','contacted','closed'],default:'new'}},{timestamps:true});
export default mongoose.model('Enquiry',schema);
