"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useForm, Controller, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useAuthStore } from "@/stores/auth-store";
import {
  getUserProfile,
  setUserProfile,
  isUsernameAvailable,
  reserveUsername,
  releaseUsername,
} from "@/lib/firebase/firestore";
import { uploadProfilePicture } from "@/lib/firebase/storage";
import { profileSchema, ProfileFormData } from "@/lib/validators/profile";
import { GENDER_OPTIONS, INTEREST_OPTIONS } from "@/lib/constants";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Loader2, Camera, Plus, X } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { motion } from "framer-motion";

export default function ProfileSetupPage() {
  const router = useRouter();
  const { user, setProfileCompleted, setProfile } = useAuthStore();
  const [loading, setLoading] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [checkingUsername, setCheckingUsername] = useState(false);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [existingProfile, setExistingProfile] = useState<any>(null);

  const {
    register,
    handleSubmit,
    setValue,
    control,
    formState: { errors },
  } = useForm<ProfileFormData>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      firstName: "",
      lastName: "",
      username: "",
      email: user?.email || "",
      mobile: "",
      age: undefined,
      gender: "",
      interests: [],
    },
  });

  const selectedInterests = useWatch({ control, name: "interests" }) || [];
  const watchedFirstName = useWatch({ control, name: "firstName" }) || "";

  // Load profile if already exists
  useEffect(() => {
    async function loadProfile() {
      if (user) {
        try {
          const profile = await getUserProfile(user.uid);
          if (profile) {
            setExistingProfile(profile);
            setValue("firstName", profile.firstName || "");
            setValue("lastName", profile.lastName || "");
            setValue("username", profile.username || "");
            setValue("mobile", profile.mobile || "");
            setValue("age", profile.age ? Number(profile.age) : undefined as any);
            setValue("gender", profile.gender || "");
            setValue("interests", profile.interests || []);
            if (profile.photoURL) {
              setImagePreview(profile.photoURL);
            }
          }
        } catch (error) {
          console.error("Error loading profile:", error);
        }
      }
    }
    loadProfile();
  }, [user, setValue]);

  // Sync email when user loads
  useEffect(() => {
    if (user?.email) {
      setValue("email", user.email);
    }
  }, [user, setValue]);

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 2 * 1024 * 1024) {
        toast.error("Image size must be less than 2MB");
        return;
      }
      setImageFile(file);
      const reader = new FileReader();
      reader.onloadend = () => {
        setImagePreview(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const toggleInterest = (interest: string) => {
    const updated = selectedInterests.includes(interest)
      ? selectedInterests.filter((i) => i !== interest)
      : [...selectedInterests, interest];
    setValue("interests", updated, { shouldValidate: true });
  };

  const onSubmit = async (values: ProfileFormData) => {
    if (!user) {
      console.error("[ProfileSetup] Form submitted but no authenticated user found.");
      return;
    }
    setLoading(true);
    console.log("[ProfileSetup] Submission started for UID:", user.uid, "Values:", values);

    try {
      const usernameNormalized = values.username.toLowerCase();
      const originalUsername = existingProfile?.username?.toLowerCase();
      let photoURL = imagePreview || "";

      // 1. Handle username uniqueness check if changed
      if (usernameNormalized !== originalUsername) {
        console.log("[ProfileSetup] Username changed from", originalUsername, "to", usernameNormalized);
        setCheckingUsername(true);
        const available = await isUsernameAvailable(usernameNormalized);
        console.log("[ProfileSetup] Username check result:", { usernameNormalized, available });
        
        if (!available) {
          toast.error("Username is already taken");
          setLoading(false);
          setCheckingUsername(false);
          return;
        }

        // Release old username
        if (originalUsername) {
          console.log("[ProfileSetup] Releasing old username:", originalUsername);
          await releaseUsername(originalUsername);
        }
        // Reserve new username
        console.log("[ProfileSetup] Reserving new username:", usernameNormalized);
        await reserveUsername(usernameNormalized, user.uid);
        setCheckingUsername(false);
      }

      // 2. Upload profile image to Storage if changed
      if (imageFile) {
        console.log("[ProfileSetup] New profile image file detected. Starting upload...");
        setUploadingImage(true);
        try {
          photoURL = await uploadProfilePicture(user.uid, imageFile);
          console.log("[ProfileSetup] Image uploaded successfully. photoURL:", photoURL);
        } catch (storageErr) {
          console.error("[ProfileSetup] Storage upload failed:", storageErr);
          toast.error("Failed to upload profile picture. Continuing...");
        } finally {
          setUploadingImage(false);
        }
      }

      // 3. Save profile to Firestore
      const profileData = {
        ...values,
        fullName: `${values.firstName} ${values.lastName}`,
        avatar: photoURL,
        photoURL,
        preferences: {
          theme: "dark",
          currency: "INR",
          notificationsEnabled: true,
        },
        profileCompleted: true,
      };

      console.log("[ProfileSetup] Saving user profile to Firestore path 'users/" + user.uid + "/profile/data'", profileData);
      await setUserProfile(user.uid, profileData);
      console.log("[ProfileSetup] Profile saved to Firestore successfully.");

      console.log("[ProfileSetup] Updating local AuthStore profile & profileCompleted state to true");
      setProfile(profileData as any);
      setProfileCompleted(true);
      toast.success("Profile saved successfully!");
      
      console.log("[ProfileSetup] Redirecting user to Dashboard root page '/'");
      router.push("/");
    } catch (error: any) {
      console.error("[ProfileSetup] Error in submission flow:", error);
      toast.error("An error occurred while saving your profile. Please try again.");
    } finally {
      setLoading(false);
      setCheckingUsername(false);
      setUploadingImage(false);
      console.log("[ProfileSetup] Submission flow finished. States reset.");
    }
  };

  return (
    <div className="min-h-screen bg-background py-10 px-4 flex justify-center items-center relative overflow-hidden">
      {/* Decorative background blur */}
      <div className="absolute top-[-10%] right-[-10%] h-[400px] w-[400px] rounded-full bg-primary/5 blur-[100px]" />
      <div className="absolute bottom-[-10%] left-[-10%] h-[400px] w-[400px] rounded-full bg-indigo-500/5 blur-[100px]" />

      <motion.div
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="w-full max-w-2xl z-10"
      >
        <Card className="glass-card border-border shadow-xl">
          <CardHeader className="space-y-1 text-center">
            <CardTitle className="text-2xl font-bold tracking-tight">Complete your profile</CardTitle>
            <CardDescription>
              We need a few details to customize your financial workspace.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
              {/* Photo Upload Section */}
              <div className="flex flex-col items-center justify-center space-y-3">
                <div className="relative group">
                  <Avatar className="h-24 w-24 border-2 border-border shadow-md select-none">
                    <AvatarImage src={imagePreview || ""} />
                    <AvatarFallback className="bg-primary/10 text-primary text-xl font-bold">
                      {watchedFirstName ? watchedFirstName.substring(0, 1).toUpperCase() : "?"}
                    </AvatarFallback>
                  </Avatar>
                  <label
                    htmlFor="profile-pic"
                    className="absolute inset-0 flex items-center justify-center bg-black/60 rounded-full opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer text-white"
                  >
                    <Camera className="h-6 w-6" />
                  </label>
                  <input
                    type="file"
                    id="profile-pic"
                    accept="image/*"
                    onChange={handleImageChange}
                    className="hidden"
                    disabled={loading}
                  />
                </div>
                <span className="text-xs text-muted-foreground">Click to upload avatar (Max 2MB)</span>
              </div>

              {/* Name Details */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="firstName">First Name</Label>
                  <Input
                    id="firstName"
                    type="text"
                    placeholder="John"
                    className="bg-background/50"
                    disabled={loading}
                    {...register("firstName")}
                  />
                  {errors.firstName && (
                    <p className="text-xs text-destructive">{errors.firstName.message}</p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="lastName">Last Name</Label>
                  <Input
                    id="lastName"
                    type="text"
                    placeholder="Doe"
                    className="bg-background/50"
                    disabled={loading}
                    {...register("lastName")}
                  />
                  {errors.lastName && (
                    <p className="text-xs text-destructive">{errors.lastName.message}</p>
                  )}
                </div>
              </div>

              {/* Username & Email */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="username">Username</Label>
                  <Input
                    id="username"
                    type="text"
                    placeholder="johndoe_12"
                    className="bg-background/50"
                    disabled={loading}
                    {...register("username")}
                  />
                  {errors.username && (
                    <p className="text-xs text-destructive">{errors.username.message}</p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="email">Email</Label>
                  <Input
                    id="email"
                    type="email"
                    className="bg-muted text-muted-foreground cursor-not-allowed"
                    readOnly
                    {...register("email")}
                  />
                </div>
              </div>

              {/* Mobile, Age & Gender */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="mobile">Mobile Number</Label>
                  <Input
                    id="mobile"
                    type="text"
                    placeholder="9876543210"
                    className="bg-background/50"
                    disabled={loading}
                    {...register("mobile")}
                  />
                  {errors.mobile && (
                    <p className="text-xs text-destructive">{errors.mobile.message}</p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="age">Age</Label>
                  <Input
                    id="age"
                    type="number"
                    placeholder="25"
                    className="bg-background/50"
                    disabled={loading}
                    {...register("age", { valueAsNumber: true })}
                  />
                  {errors.age && (
                    <p className="text-xs text-destructive">{errors.age.message}</p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="gender">Gender</Label>
                  <Controller
                    name="gender"
                    control={control}
                    render={({ field }) => (
                      <Select
                        onValueChange={field.onChange}
                        value={field.value ?? ""}
                        disabled={loading}
                      >
                        <SelectTrigger className="bg-background/50 border-input">
                          <SelectValue placeholder="Select gender" />
                        </SelectTrigger>
                        <SelectContent>
                          {GENDER_OPTIONS.map((opt) => (
                            <SelectItem key={opt.value} value={opt.value}>
                              {opt.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                  {errors.gender && (
                    <p className="text-xs text-destructive">{errors.gender.message}</p>
                  )}
                </div>
              </div>

              {/* Interests Multi-select */}
              <div className="space-y-3">
                <Label>Financial Goals / Interests</Label>
                <div className="flex flex-wrap gap-2 p-3 rounded-lg border border-border bg-background/30 max-h-32 overflow-y-auto">
                  {INTEREST_OPTIONS.map((interest) => {
                    const isSelected = selectedInterests.includes(interest);
                    return (
                      <Badge
                        key={interest}
                        variant={isSelected ? "default" : "outline"}
                        className={`cursor-pointer transition-all hover:scale-105 select-none ${
                          isSelected ? "bg-primary text-white" : "hover:bg-primary/10"
                        }`}
                        onClick={() => toggleInterest(interest)}
                      >
                        {interest}
                        {isSelected ? (
                          <X className="ml-1 h-3 w-3 inline" />
                        ) : (
                          <Plus className="ml-1 h-3 w-3 inline" />
                        )}
                      </Badge>
                    );
                  })}
                </div>
                {errors.interests && (
                  <p className="text-xs text-destructive">{errors.interests.message}</p>
                )}
              </div>

              <div className="pt-4 flex justify-end gap-3">
                <Button
                  type="submit"
                  className="w-full sm:w-auto min-w-[150px]"
                  disabled={loading || uploadingImage || checkingUsername}
                >
                  {loading ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Saving Profile...
                    </>
                  ) : (
                    "Save & Continue"
                  )}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </motion.div>
    </div>
  );
}
